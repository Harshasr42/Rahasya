// POST /api/extract — doc 05 §5–§6, doc 12 T-11.
// Order: auth → rate limits → idempotent replay → Turnstile (single-use) → upload checks → atomic quota → Claude → Zod → states → store (no image).
import { extractLabel, extractModel, extractProvider } from "@/lib/extractor";
import { PROMPT_VERSION, type LabelImage } from "@/lib/extractPrompt";
import { checkUpload, MAX_BYTES } from "@/lib/upload";
import { verifyTurnstile } from "@/lib/turnstile";
import { clientIp, fail, hit, hitIp, isError, json, requireCaller } from "@/lib/server";
import { mapExtraction, toPackText } from "@/nutrition/extraction";
import { checkSanity } from "@/nutrition/sanity";
import { applySecondRead, secondReadTargets } from "@/nutrition/secondRead";
import { NUT_COLS, packStored, packToRow, recordToRow, rowToRecord, scanCols, type ScanNutrientRow, type ScanRow } from "@/lib/scanRows";
import { loadScan } from "@/lib/loaders";
import { acceptLabel, fixBasis } from "@/lib/nutrition-resolver/layers/layer4-vision";
import { validateContribution } from "@/catalogue/contribution";
import { contributionFromScan } from "@/catalogue/fromScan";
import { shareContribution } from "@/catalogue/share";
import { checkBarcode } from "@/products/barcode";
import { after } from "next/server";

// POST handlers are never cached; responses also send Cache-Control: no-store (doc 05 §5).
// 60 s: the first read plus at most one T4 second read, each inside the provider's own budget (≤ 25 s).
export const maxDuration = 60;

/** Form fields: the nutrition photo is required; the ingredients and front photos are optional (T1, one model call). */
const IMAGE_FIELDS = [
  ["image", "nutrition"],
  ["image_ingredients", "ingredients"],
  ["image_front", "front"],
] as const;

export async function POST(req: Request): Promise<Response> {
  if (!extractProvider()) return fail(503, "not_configured", "Label reading is not configured.");
  const caller = await requireCaller(req);
  if (isError(caller)) return fail(caller.status, caller.code, caller.message);

  if (Number(req.headers.get("content-length") ?? "0") > IMAGE_FIELDS.length * MAX_BYTES + 64 * 1024) return fail(413, "too_large", "The image is larger than 5 MB.");

  try {
    if (!(await hitIp(clientIp(req), "extract", 60, 20))) return fail(429, "rate_limited", "Too many requests. Please wait a minute.");
    if (!(await hit(caller, "extract", 60, 10))) return fail(429, "rate_limited", "Too many requests. Please wait a minute.");
  } catch {
    return fail(503, "rate_limit_unavailable", "Please try again shortly.");
  }

  let form: FormData;
  try {
    form = await req.formData();
  } catch {
    return fail(400, "bad_request", "Expected multipart form data.");
  }
  const idempotencyKey = String(form.get("idempotencyKey") ?? "");
  if (!/^[A-Za-z0-9-]{8,80}$/.test(idempotencyKey)) return fail(400, "bad_request", "Missing idempotency key.");

  // A retry with the same key returns the stored result and does not use quota again (doc 05 §5).
  const prior = await caller.db
    .from("extract_idempotency")
    .select("scan_id,created_at")
    .eq("key", idempotencyKey)
    .gte("created_at", new Date(Date.now() - 10 * 60_000).toISOString())
    .maybeSingle();
  if (prior.data) {
    const replay = await loadScan(caller, prior.data.scan_id as string);
    if (replay) return json({ status: "ok", scanId: replay.scan.id, product: replay.product, nutrients: replay.nutrients, ...(replay.pack ? { pack: replay.pack } : {}) });
  }

  const ts = await verifyTurnstile(String(form.get("turnstileToken") ?? "") || null, clientIp(req));
  if (!ts.ok) return fail(403, "turnstile_failed", "Couldn't verify — retry.");

  if (!(form.get("image") instanceof Blob)) return fail(400, "bad_request", "No image.");
  const images: LabelImage[] = [];
  for (const [field, slot] of IMAGE_FIELDS) {
    const file = form.get(field);
    if (file === null) continue;
    if (!(file instanceof Blob)) return fail(400, "bad_request", "No image.");
    if (file.size > MAX_BYTES) return fail(413, "too_large", "The image is larger than 5 MB.");
    const bytes = new Uint8Array(await file.arrayBuffer());
    const check = checkUpload(bytes);
    if (!check.ok) return fail(check.status, check.code, "This file can't be used. Please take a photo of the label.");
    images.push({ slot, bytes, type: check.type });
  }

  const quota = await caller.db.rpc("use_ai_quota", { h: caller.householdId });
  if (quota.error) return fail(503, "quota_unavailable", "Please try again shortly.");
  if (quota.data !== true) return fail(429, "quota_exhausted", "Today's scan limit is reached.");

  const started = Date.now();
  const result = await extractLabel(images);
  // Structured log only: never image bytes, OCR text, names or tokens (doc 05 §10).
  console.info(JSON.stringify({ route: "extract", household: caller.householdId.slice(0, 8), ok: result.ok, images: images.length, ms: Date.now() - started }));
  if (!result.ok) {
    if (result.reason === "timeout") return fail(504, "timeout", "We couldn't read the label right now.");
    return fail(502, "provider", "We couldn't read the label right now.");
  }

  const pack = toPackText(result.output);
  const scan = await caller.db
    .from("scans")
    .insert({
      household_id: caller.householdId,
      product_name: result.output.product.name,
      brand: result.output.product.brand,
      variant: result.output.product.variant,
      net_qty: result.output.product.net_qty,
      net_unit: result.output.product.net_unit,
      serving_qty: result.output.product.serving_qty,
      serving_unit: result.output.product.serving_unit,
      pieces_per_serving: result.output.product.pieces_per_serving,
      fssai_licence: result.output.product.fssai_licence,
      model_id: result.model,
      prompt_version: PROMPT_VERSION,
      quality_version: String(form.get("qualityVersion") ?? "").slice(0, 20) || null,
      ...(pack && packStored() ? packToRow(pack) : {}),
    })
    .select(scanCols())
    .single();
  if (scan.error || !scan.data) return fail(500, "db_error", "Could not save the scan.");
  const scanRow = scan.data as unknown as ScanRow;

  const mapped = mapExtraction(result.output, scanRow.id, scanRow.created_at);
  if (mapped.status === "retake") {
    await caller.db.from("scans").delete().eq("id", scanRow.id);
    return json(mapped); // no values
  }

  // T4: at most ONE second read, only for rows the T2 cross-checks flagged or mapping left as needs_review. It uses quota.
  // Rows whose "per" the label itself disproves are corrected first, which also saves the second read they would cause.
  const basis = fixBasis(mapped.nutrients, mapped.pack);
  let nutrients = basis.nutrients;
  let secondRead: { status: "done"; agreed: string[]; disagreed: string[] } | { status: "skipped"; reason: "quota" | "provider"; fields: string[] } | undefined;
  const targets = secondReadTargets(nutrients, checkSanity(nutrients, mapped.pack?.ingredients ?? null, mapped.pack ?? {}));
  if (targets.length) {
    const q2 = await caller.db.rpc("use_ai_quota", { h: caller.householdId });
    if (q2.error || q2.data !== true) secondRead = { status: "skipped", reason: "quota", fields: targets };
    else {
      const t2 = Date.now();
      const again = await extractLabel(images, targets);
      console.info(JSON.stringify({ route: "extract", step: "second_read", household: caller.householdId.slice(0, 8), ok: again.ok, rows: targets.length, ms: Date.now() - t2 }));
      if (!again.ok) secondRead = { status: "skipped", reason: "provider", fields: targets };
      else {
        const m2 = mapExtraction(again.output, scanRow.id, scanRow.created_at);
        const merged = applySecondRead(nutrients, m2.status === "ok" ? m2.nutrients : null, targets);
        nutrients = merged.nutrients;
        secondRead = { status: "done", agreed: merged.agreed, disagreed: merged.disagreed };
      }
    }
  }

  // A label that passes every check can be used at once (live_decoded); anything doubtful waits for the user, as before.
  const label = acceptLabel(nutrients, mapped.pack, basis.fixed);
  nutrients = label.nutrients;

  const ins = await caller.db.from("scan_nutrients").insert(nutrients.map((n) => recordToRow(n, scanRow.id))).select(NUT_COLS);
  if (ins.error) return fail(500, "db_error", "Could not save the scan.");
  await caller.db.from("extract_idempotency").upsert({ household_id: caller.householdId, key: idempotencyKey, scan_id: scanRow.id });

  // Shared with other users only when the app says so (share=1: the Privacy switch) and every check passed. Product facts
  // only (contribution.ts refuses the rest); after the answer, so it never delays or breaks a scan.
  const code = checkBarcode(String(form.get("barcode") ?? ""));
  if (label.accepted && form.get("share") === "1" && code.kind === "gtin") {
    const entry = validateContribution(contributionFromScan({ ...mapped.product, barcode: code.code }, nutrients, nutrients, mapped.pack));
    if (entry.ok)
      after(async () => {
        const shared = (await hit(caller, "catalogue_contribute_day", 86_400, 20)) ? await shareContribution(caller, entry.row) : null;
        if (shared && !shared.ok) console.error(JSON.stringify({ route: "extract", step: "share", error: shared.reason }));
      });
  }

  return json({
    status: "ok",
    accepted: label.accepted,
    ...(basis.fixed ? { basisFixed: true } : {}),
    scanId: scanRow.id,
    product: mapped.product,
    nutrients: (ins.data as unknown as ScanNutrientRow[]).map((n) => rowToRecord(n, scanRow)),
    model: extractModel(),
    ...(mapped.pack ? { pack: mapped.pack } : {}),
    ...(secondRead ? { secondRead } : {}),
  });
}
