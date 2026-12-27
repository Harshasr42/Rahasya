// POST /api/products/estimate — for food without a nutrition table. Two forms:
// - JSON (free, no AI): {query} lists common foods; {foodId} or {ingredients} returns an estimate.
// - multipart {image, barcode?} (one AI call: sign-in, per-user limit, daily quota): a pack front looks for a bigger pack
//   of the same product first; an ingredient list is estimated; plain food returns choices for the user to confirm.
// The photo is held in memory for this request only.
import { z } from "zod";
import { aiJson } from "@/lib/aiJson";
import { extractProvider } from "@/lib/extractor";
import { fail, hit, isError, json, publicRoute, readJson, requireCaller, spendAiQuota } from "@/lib/server";
import { checkUpload, MAX_BYTES } from "@/lib/upload";
import { mergeLayers, toPayload, type LayerResult } from "@/lib/nutrition-resolver/merger";
import { commonFood, estimateFromFood, estimateFromIngredients, findCommonFoods } from "@/lib/nutrition-resolver/layers/layer5-estimate";
import { readSnap } from "@/lib/nutrition-resolver/layers/layer4-vision";
import { resolve } from "@/lib/nutrition-resolver/server";
import { productView, resolvedView } from "@/lib/nutrition-resolver/view";
import type { CommonFood } from "@/data/refs/commonFoods";
import { checkBarcode } from "@/products/barcode";

export const maxDuration = 30;
const BodyZ = z.union([z.strictObject({ query: z.string().trim().min(1).max(60) }), z.strictObject({ foodId: z.string().max(40) }), z.strictObject({ ingredients: z.string().trim().min(3).max(2000) })]);
const choice = (f: CommonFood) => ({ id: f.id, name: f.name, portions: f.portions });

/** `ingredients` were read from the user's own packet: they answer allergy questions even when nothing can be estimated. */
function answer(layer: LayerResult | null, extra: object, barcode: string | null = null, ingredients: string | null = null) {
  const layers: LayerResult[] = [...(layer ? [layer] : []), ...(ingredients ? [{ layer: 4 as const, origin: "your_packet" as const, product: {}, nutrients: [], ingredients }] : [])];
  if (!layers.length) return json({ status: "cannot_estimate", ...extra });
  const m = mergeLayers(layers);
  return json({ status: layer ? "estimate" : "ingredients_only", view: productView(m), payload: toPayload(m, barcode), ...extra });
}

async function photo(req: Request): Promise<Response> {
  if (!extractProvider()) return fail(503, "not_configured", "Photo reading is not configured.");
  const caller = await requireCaller(req);
  if (isError(caller)) return fail(caller.status, caller.code, caller.message);
  if (!(await hit(caller, "estimate", 60, 6))) return fail(429, "rate_limited", "Too many requests. Please wait a minute.");
  if (Number(req.headers.get("content-length") ?? "0") > MAX_BYTES + 64 * 1024) return fail(413, "too_large", "The image is larger than 5 MB.");
  const form = await req.formData().catch(() => null);
  const file = form?.get("image");
  if (!file || typeof file === "string") return fail(400, "bad_request", "No image.");
  const code = checkBarcode(String(form!.get("barcode") ?? ""));
  const barcode = code.kind === "gtin" ? code.code : null;
  const bytes = new Uint8Array(await file.arrayBuffer());
  const up = checkUpload(bytes);
  if (!up.ok) return fail(up.status, up.code, "This image can't be read.");
  const quota = await spendAiQuota(caller); // after the cheap checks, so a bad file costs nothing
  if (quota !== "ok") return quota === "exhausted" ? fail(429, "quota_exhausted", "Today's reading limit is reached.") : fail(503, "quota_unavailable", "Please try again shortly.");
  const r = await readSnap({ bytes, type: up.type }, aiJson);
  if (!r.ok) return fail(502, "provider", "We couldn't read the photo right now.");
  const s = r.snap;
  if (s.kind === "nutrition_table") return json({ status: "use_label_reader" });
  if (s.kind === "food") return json({ status: "choose_food", foods: s.foodIds.flatMap((id) => { const f = commonFood(id); return f ? [choice(f)] : []; }) });
  if (s.kind === "pack_front" && s.name) {
    const front = { brand: s.brand, name: s.name, flavour: s.flavour };
    const found = await resolve({ barcode, front }, null); // free sources only
    if (found.merged?.base) return json({ ...resolvedView(found), front });
    return s.ingredients ? answer(estimateFromIngredients(s.ingredients), { front }, barcode, s.ingredients) : json({ status: "need_ingredients", front });
  }
  if (s.ingredients) return answer(estimateFromIngredients(s.ingredients), {}, barcode, s.ingredients);
  return json({ status: "retake" });
}

export const POST = publicRoute("estimate_ip", 30, async (req) => {
  if (req.headers.get("content-type")?.startsWith("multipart/form-data")) return photo(req);
  const b = BodyZ.safeParse(await readJson(req, 8192));
  if (!b.success) return fail(400, "bad_request", "Send a food name, a food or an ingredient list.");
  if ("query" in b.data) return json({ status: "foods", foods: findCommonFoods(b.data.query).map(choice) });
  if ("ingredients" in b.data) return answer(estimateFromIngredients(b.data.ingredients), {}, null, b.data.ingredients);
  const f = commonFood(b.data.foodId);
  return f ? answer(estimateFromFood(f), { food: choice(f) }) : fail(404, "unknown_food", "Pick a food from the list.");
});
