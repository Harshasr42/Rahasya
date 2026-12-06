// Gemini vision call that TRANSCRIBES a shop bill's item lines. Server-only. The image is sent to the provider for
// this one call and never stored or logged. Output is untrusted: src/retail/billExtraction.ts re-parses and checks it.
import "server-only";
import { geminiConfigured, geminiModels } from "./gemini";
import type { ImageType } from "./upload";

const BASE = "https://generativelanguage.googleapis.com/v1beta/models";
const TIMEOUT_MS = 20_000;

export const BILL_EXTRACT_SYSTEM = `You transcribe the purchased item lines of a printed shop bill / invoice from India.
Rules — follow every one:
- Copy text and numbers exactly as printed. Never calculate, round, correct or guess a value; use null when a value is not printed or not legible.
- One entry per purchased item line. Copy the item name exactly as printed (abbreviations included); do not expand it into a brand.
- Ignore HSN codes, GST/tax lines, discounts, the store header, customer and payment details.
- qty, unit_price and amount are the line's quantity, per-unit selling price and line amount as printed (numbers only, no currency symbol).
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
          qty: { type: "STRING", nullable: true },
          unit_price: { type: "STRING", nullable: true },
          amount: { type: "STRING", nullable: true },
        },
      },
    },
    total: { type: "STRING", nullable: true },
  },
};

export type BillExtractAiResult = { ok: true; output: unknown; model: string } | { ok: false; reason: "not_configured" | "timeout" | "provider" | "invalid_output" | "refusal" };

export async function billExtractAi(image: Uint8Array, mediaType: ImageType): Promise<BillExtractAiResult> {
  if (!geminiConfigured()) return { ok: false, reason: "not_configured" };
  const model = geminiModels()[0];
  let res: Response;
  try {
    res = await fetch(`${BASE}/${encodeURIComponent(model)}:generateContent`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-goog-api-key": process.env.GEMINI_API_KEY! },
      signal: AbortSignal.timeout(TIMEOUT_MS),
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
