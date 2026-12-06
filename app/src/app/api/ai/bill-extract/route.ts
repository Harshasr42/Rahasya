// POST /api/ai/bill-extract (multipart: image) → the bill's item lines, re-parsed and arithmetic-checked.
// Public like the rest of the simulated store counter: per-IP rate-limited, 5 MB / type / dimension checks, the
// image is never stored. The operator reviews every line before it joins the bill.
import { fail, json, publicRoute } from "@/lib/server";
import { billExtractAi } from "@/lib/billExtract";
import { checkUpload, MAX_BYTES } from "@/lib/upload";
import { validateBillExtraction } from "@/retail/billExtraction";

export const maxDuration = 30;

export const POST = publicRoute("bill_extract_ip", 6, async (req) => {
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
  const ai = await billExtractAi(bytes, up.type);
  if (!ai.ok) return ai.reason === "not_configured" ? fail(503, "not_configured", "Bill reading is not configured.") : fail(502, ai.reason, "Could not read the bill.");
  const out = validateBillExtraction(ai.output);
  if (!out) return fail(502, "invalid_output", "Could not read the bill.");
  return json({ ...out, model: ai.model });
});
