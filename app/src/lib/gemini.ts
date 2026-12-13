// Gemini vision extraction (REST generateContent with a response schema). The model ONLY copies printed values.
// Same prompt, same Zod contract and same LLM gate as the Claude path (doc 03 §4, doc 12 T-10/T-11).
import "server-only";
import { ExtractionToolOutputZ } from "@/contracts";
import { NUTRIENT_IDS } from "@/types/nutrition";
import { EXTRACT_TIMEOUT_MS, SLOT_NAME, SYSTEM, secondReadText, type LabelImage } from "./extractPrompt";
import type { ExtractCallResult } from "./claude";

const BASE = "https://generativelanguage.googleapis.com/v1beta/models";

/** GEMINI_MODEL may list several models, comma-separated: tried in order on overload (429/5xx) or timeout. */
export const geminiModels = () => (process.env.GEMINI_MODEL ?? "").split(",").map((m) => m.trim()).filter(Boolean);
export const geminiModel = () => geminiModels()[0] ?? "";
/** Total time budget across fallbacks, per call (the extract route allows 60 s for a read plus one T4 second read). */
const TOTAL_BUDGET_MS = 25_000;
export const geminiConfigured = () => Boolean(process.env.GEMINI_API_KEY && geminiModel());

const str = { type: "STRING", nullable: true } as const;
const dec = { type: "STRING", nullable: true, description: 'Decimal number exactly as printed, e.g. "12.5"' } as const;
const read = { type: "OBJECT", required: ["text", "legible"], properties: { text: str, legible: { type: "BOOLEAN" } } } as const;

// OpenAPI-subset schema; propertyOrdering keeps image_quality first.
const SCHEMA = {
  type: "OBJECT",
  required: ["image_quality", "product", "fields", "pack"],
  propertyOrdering: ["image_quality", "product", "fields", "pack"],
  properties: {
    image_quality: {
      type: "OBJECT",
      required: ["nutrition_table_visible", "readable", "issues"],
      propertyOrdering: ["nutrition_table_visible", "readable", "issues"],
      properties: {
        nutrition_table_visible: { type: "BOOLEAN" },
        readable: { type: "BOOLEAN" },
        issues: { type: "ARRAY", items: { type: "STRING", enum: ["blur", "dark", "glare", "resolution", "tilted", "no_table", "cut_off"] } },
      },
    },
    product: {
      type: "OBJECT",
      required: ["name", "brand", "variant", "net_qty", "net_unit", "serving_qty", "serving_unit", "pieces_per_serving", "fssai_licence"],
      properties: {
        name: str,
        brand: str,
        variant: str,
        net_qty: dec,
        net_unit: { type: "STRING", nullable: true, enum: ["g", "ml"] },
        serving_qty: dec,
        serving_unit: { type: "STRING", nullable: true, enum: ["g", "ml"] },
        pieces_per_serving: dec,
        fssai_licence: str,
      },
    },
    fields: {
      type: "ARRAY",
      items: {
        type: "OBJECT",
        required: ["nutrient_id", "printed_name", "value", "unit", "basis", "legible"],
        properties: {
          nutrient_id: { type: "STRING", enum: [...NUTRIENT_IDS] },
          printed_name: { type: "STRING" },
          value: dec,
          unit: str,
          basis: { type: "STRING", nullable: true, enum: ["per_100g", "per_100ml", "per_serving", "per_pack"] },
          legible: { type: "BOOLEAN" },
        },
      },
    },
    pack: {
      type: "OBJECT",
      required: ["ingredients", "allergen_statement", "may_contain_statement", "veg_mark", "claims", "best_before", "mfg_date"],
      properties: {
        ingredients: read,
        allergen_statement: read,
        may_contain_statement: read,
        veg_mark: { type: "STRING", enum: ["green", "brown", "none", "unreadable"] },
        claims: { type: "ARRAY", items: { type: "OBJECT", required: ["text", "legible"], properties: { text: { type: "STRING" }, legible: { type: "BOOLEAN" } } } },
        best_before: read,
        mfg_date: read,
      },
    },
  },
};

interface GeminiResponse {
  candidates?: { content?: { parts?: { text?: string }[] }; finishReason?: string }[];
  promptFeedback?: { blockReason?: string };
  modelVersion?: string;
}

export async function extractLabelGemini(images: LabelImage[], focus?: readonly string[]): Promise<ExtractCallResult> {
  const deadline = Date.now() + TOTAL_BUDGET_MS;
  let last: ExtractCallResult = { ok: false, reason: "provider" };
  // Two passes: Gemini overload (503) is usually momentary.
  for (const model of [...geminiModels(), ...geminiModels()]) {
    const remaining = deadline - Date.now();
    if (remaining < 3000) break;
    last = await callModel(model, images, Math.min(EXTRACT_TIMEOUT_MS, remaining), focus);
    // Only overload/timeout moves on to the next model; a real answer (or refusal/invalid output) is final.
    if (last.ok || (last.reason !== "timeout" && last.reason !== "provider")) return last;
  }
  return last;
}

async function callModel(model: string, images: LabelImage[], timeoutMs: number, focus?: readonly string[]): Promise<ExtractCallResult> {
  const key = process.env.GEMINI_API_KEY;
  if (!key) return { ok: false, reason: "provider" };
  let res: Response;
  try {
    res = await fetch(`${BASE}/${encodeURIComponent(model)}:generateContent`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-goog-api-key": key },
      signal: AbortSignal.timeout(timeoutMs),
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: SYSTEM }] },
        contents: [
          {
            role: "user",
            parts: [
              ...images.flatMap((i) => [{ text: SLOT_NAME[i.slot] }, { inline_data: { mime_type: i.type, data: Buffer.from(i.bytes).toString("base64") } }]),
              { text: focus?.length ? secondReadText(focus) : "Transcribe this packet." },
            ],
          },
        ],
        generationConfig: { responseMimeType: "application/json", responseSchema: SCHEMA, temperature: 0 },
      }),
    });
  } catch (e) {
    return { ok: false, reason: (e as Error).name === "TimeoutError" ? "timeout" : "provider" };
  }
  if (!res.ok) return { ok: false, reason: "provider" }; // body may echo the request; never log it
  const body = (await res.json().catch(() => null)) as GeminiResponse | null;
  if (!body) return { ok: false, reason: "invalid_output" };
  const cand = body.candidates?.[0];
  if (body.promptFeedback?.blockReason || cand?.finishReason === "SAFETY" || cand?.finishReason === "PROHIBITED_CONTENT") return { ok: false, reason: "refusal" };
  const text = cand?.content?.parts?.map((p) => p.text ?? "").join("") ?? "";
  if (!text) return { ok: false, reason: "no_tool_call" };
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    return { ok: false, reason: "invalid_output" };
  }
  const parsed = ExtractionToolOutputZ.safeParse(json);
  if (!parsed.success) return { ok: false, reason: "invalid_output" };
  return { ok: true, output: parsed.data, model: body.modelVersion ?? model };
}
