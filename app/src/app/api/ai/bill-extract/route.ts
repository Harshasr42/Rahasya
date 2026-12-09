// POST /api/ai/bill-extract (multipart: image) → the bill's item lines, re-parsed and arithmetic-checked.
// Paid vision call: needs a signed-in caller (anonymous sign-in is Turnstile-protected), a per-user limit and the daily
// household AI quota, on top of the per-IP limit. 5 MB / type / dimension checks first; the image is never stored. The operator reviews every line before it joins the bill.
// Logs carry operational metadata only (status, model id, duration, line count, error code): never item names, prices,
// quantities or anything else read from the bill.
import { fail, hit, json, publicRoute, requireCaller, isError, spendAiQuota } from "@/lib/server";
import { billExtractAi } from "@/lib/billExtract";
import { checkUpload, MAX_BYTES } from "@/lib/upload";

const log = (status: number, started: number, extra: { model?: string | null; lines?: number; error?: string; attempts?: number }) =>
  (status < 400 ? console.log : console.error)(JSON.stringify({ route: "bill_extract", status, ms: Date.now() - started, ...extra }));

export const maxDuration = 30;

export const POST = publicRoute("bill_extract_ip", 6, async (req) => {
  const caller = await requireCaller(req);
  if (isError(caller)) return fail(caller.status, caller.code, caller.message);
  if (!(await hit(caller, "bill_extract", 60, 6))) return fail(429, "rate_limited", "Too many requests. Please wait a minute.");
  if (Number(req.headers.get("content-length") ?? "0") > MAX_BYTES + 64 * 1024) return fail(413, "too_large", "The image is larger than 5 MB.");
  let file: FormDataEntryValue | null;
  try {
    file = (await req.formData()).get("image");
  } catch {
    return fail(400, "bad_request", "Expected multipart form data.");
  }
  if (!file || typeof file === "string") return fail(400, "bad_request", "Missing image.");
  const bytes = new Uint8Array(await file.arrayBuffer());
  const up = checkUpload(bytes);
  if (!up.ok) return fail(up.status, up.code, "This image can't be read.");
  const spend = await spendAiQuota(caller); // after the cheap checks, so a bad file costs nothing
  if (spend === "unavailable") return fail(503, "quota_unavailable", "Please try again shortly.");
  if (spend === "exhausted") return fail(429, "quota_exhausted", "Today's reading limit is reached.");
  const started = Date.now();
  const ai = await billExtractAi(bytes, up.type);
  if (!ai.ok) {
    const status = ai.reason === "not_configured" ? 503 : 502;
    log(status, started, { model: ai.model, error: ai.reason, attempts: ai.attempts });
    return status === 503 ? fail(503, "not_configured", "Bill reading is not configured.") : fail(502, ai.reason, "Could not read the bill.");
  }
  log(200, started, { model: ai.model, lines: ai.extraction.items.length, attempts: ai.attempts });
  return json({ ...ai.extraction, model: ai.model });
});
