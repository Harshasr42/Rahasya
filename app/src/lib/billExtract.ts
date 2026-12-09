// Gemini vision call that TRANSCRIBES a shop bill's item lines. Server-only. The image is held in memory for this one
// request, sent to the provider and discarded: RAHASYA never stores or logs it. Output is untrusted:
// src/retail/billExtraction.ts re-parses and checks it. A provider failure or invalid output is retried ONCE on the
// next model in GEMINI_MODEL (the caller spends the AI quota once, before this call).
import "server-only";
import { geminiConfigured, geminiModels } from "./gemini";
import type { ImageType } from "./upload";
import { validateBillExtraction, type BillExtraction } from "@/retail/billExtraction";

const BASE = "https://generativelanguage.googleapis.com/v1beta/models";
const TIMEOUT_MS = 20_000;
/** Both attempts together stay inside the route's 30 s maxDuration. */
const TOTAL_BUDGET_MS = 26_000;

export const BILL_EXTRACT_SYSTEM = `You transcribe the purchased item lines of a printed shop bill / invoice from India.
Rules — follow every one:
- Copy text and numbers exactly as printed. Never calculate, round, correct or guess a value; use null when a value is not printed or not legible.
- One entry per purchased item line. Copy the item name exactly as printed (abbreviations included) into name.
- suggested_name: your reading of an abbreviated name in plain words (e.g. "BRIT MARIE GOLD" → "Britannia Marie Gold"), or null when unsure. It is shown to the user only as a suggestion.
- pack_text: the size of ONE unit only if it is printed on the line (e.g. "100G", "1KG", "500ML"), else null. Never put the quantity bought here.
- qty is the number of units bought as printed. For an item sold by weight or volume, copy the weight with its unit into qty exactly as printed (e.g. "0.5 kg", "500 g").
- unit_price is the per-unit selling price. Many Indian bills print both MRP and Rate columns: use Rate (the price charged), not MRP. For a weighed item it is the printed rate, and rate_unit is its unit if printed (e.g. "/kg", "per 100g"), else null.
- amount is the line amount as printed. Numbers only, no currency symbol.
- is_food: true for food or drink, false for clearly non-food items (soap, detergent, carry bag), null when unsure.
- Ignore HSN codes, GST/tax lines, discount and savings lines, round-off lines, the store header, customer and payment details.
- total is the bill's printed grand total (numbers only), or null.`;

const SCHEMA = {
  type: "OBJECT",
  required: ["items"],
  properties: {
    items: {
      type: "ARRAY",
      items: {
        type: "OBJECT",
        required: ["name"],
        properties: {
          name: { type: "STRING" },
          suggested_name: { type: "STRING", nullable: true },
          pack_text: { type: "STRING", nullable: true },
          qty: { type: "STRING", nullable: true },
          unit_price: { type: "STRING", nullable: true },
          rate_unit: { type: "STRING", nullable: true },
          amount: { type: "STRING", nullable: true },
          is_food: { type: "BOOLEAN", nullable: true },
        },
      },
    },
    total: { type: "STRING", nullable: true },
  },
};

export type BillExtractFailure = "not_configured" | "timeout" | "provider" | "invalid_output" | "refusal";
export type BillExtractAiResult = { ok: true; extraction: BillExtraction; model: string; attempts: number } | { ok: false; reason: BillExtractFailure; model: string | null; attempts: number };
type Attempt = { ok: true; output: unknown; model: string } | { ok: false; reason: BillExtractFailure };

/** First model, then (only on a provider failure, timeout or invalid output) the next one. Refusals are not retried. */
export async function billExtractAi(image: Uint8Array, mediaType: ImageType, now: () => number = Date.now): Promise<BillExtractAiResult> {
  if (!geminiConfigured()) return { ok: false, reason: "not_configured", model: null, attempts: 0 };
  const models = geminiModels().slice(0, 2);
  const deadline = now() + TOTAL_BUDGET_MS;
  let last: BillExtractAiResult = { ok: false, reason: "provider", model: null, attempts: 0 };
  for (const [i, model] of models.entries()) {
    const left = deadline - now();
    if (i > 0 && left < 4_000) break;
    const a = await attempt(model, image, mediaType, Math.min(TIMEOUT_MS, left));
    if (a.ok) {
      const extraction = validateBillExtraction(a.output);
      if (extraction) return { ok: true, extraction, model: a.model, attempts: i + 1 };
      last = { ok: false, reason: "invalid_output", model, attempts: i + 1 };
    } else {
      last = { ok: false, reason: a.reason, model, attempts: i + 1 };
      if (a.reason === "refusal") break;
    }
  }
  return last;
}

async function attempt(model: string, image: Uint8Array, mediaType: ImageType, timeoutMs: number): Promise<Attempt> {
  let res: Response;
  try {
    res = await fetch(`${BASE}/${encodeURIComponent(model)}:generateContent`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-goog-api-key": process.env.GEMINI_API_KEY! },
      signal: AbortSignal.timeout(timeoutMs),
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: BILL_EXTRACT_SYSTEM }] },
        contents: [{ role: "user", parts: [{ inline_data: { mime_type: mediaType, data: Buffer.from(image).toString("base64") } }, { text: "Transcribe the item lines of this bill." }] }],
        generationConfig: { responseMimeType: "application/json", responseSchema: SCHEMA, temperature: 0 },
      }),
    });
  } catch (e) {
    return { ok: false, reason: (e as Error).name === "TimeoutError" ? "timeout" : "provider" };
  }
  if (!res.ok) return { ok: false, reason: "provider" }; // the body may echo the request; never log it
  const body = (await res.json().catch(() => null)) as { candidates?: { content?: { parts?: { text?: string }[] }; finishReason?: string }[]; promptFeedback?: { blockReason?: string }; modelVersion?: string } | null;
  const cand = body?.candidates?.[0];
  if (body?.promptFeedback?.blockReason || cand?.finishReason === "SAFETY") return { ok: false, reason: "refusal" };
  const text = cand?.content?.parts?.map((p) => p.text ?? "").join("") ?? "";
  try {
    return { ok: true, output: JSON.parse(text), model: body?.modelVersion ?? model };
  } catch {
    return { ok: false, reason: "invalid_output" };
  }
}
