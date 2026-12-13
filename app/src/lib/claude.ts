// Claude vision extraction — doc 05 §6, doc 12 T-10/T-11. The model ONLY copies printed values; no maths.
import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import { EXTRACT_TIMEOUT_MS, SLOT_NAME, SYSTEM as BASE_SYSTEM, secondReadText, type LabelImage } from "./extractPrompt";
import { ExtractionToolOutputZ, type ExtractionToolOutput } from "@/contracts";
import { NUTRIENT_IDS } from "@/types/nutrition";

export const claudeModel = () => process.env.EXTRACT_MODEL || "claude-sonnet-5-5";

const SYSTEM = `${BASE_SYSTEM}
Call the record_label tool exactly once.`;


const str = { type: ["string", "null"] } as const;
const dec = { type: ["string", "null"], description: "Decimal number exactly as printed, e.g. \"12.5\"" } as const;
const read = { type: "object", additionalProperties: false, required: ["text", "legible"], properties: { text: str, legible: { type: "boolean" } } } as const;

const TOOL: Anthropic.Beta.BetaTool = {
  name: "record_label",
  description: "Record the nutrition label exactly as printed.",
  strict: true,
  input_schema: {
    type: "object",
    additionalProperties: false,
    required: ["image_quality", "product", "fields", "pack"],
    properties: {
      image_quality: {
        type: "object",
        additionalProperties: false,
        required: ["nutrition_table_visible", "readable", "issues"],
        properties: {
          nutrition_table_visible: { type: "boolean" },
          readable: { type: "boolean" },
          issues: { type: "array", items: { type: "string", enum: ["blur", "dark", "glare", "resolution", "tilted", "no_table", "cut_off"] } },
        },
      },
      product: {
        type: "object",
        additionalProperties: false,
        required: ["name", "brand", "variant", "net_qty", "net_unit", "serving_qty", "serving_unit", "pieces_per_serving", "fssai_licence"],
        properties: {
          name: str,
          brand: str,
          variant: str,
          net_qty: dec,
          net_unit: { type: ["string", "null"], enum: ["g", "ml", null] },
          serving_qty: dec,
          serving_unit: { type: ["string", "null"], enum: ["g", "ml", null] },
          pieces_per_serving: dec,
          fssai_licence: str,
        },
      },
      fields: {
        type: "array",
        items: {
          type: "object",
          additionalProperties: false,
          required: ["nutrient_id", "printed_name", "value", "unit", "basis", "legible"],
          properties: {
            nutrient_id: { type: "string", enum: [...NUTRIENT_IDS] },
            printed_name: { type: "string" },
            value: dec,
            unit: str,
            basis: { type: ["string", "null"], enum: ["per_100g", "per_100ml", "per_serving", "per_pack", null] },
            legible: { type: "boolean" },
          },
        },
      },
      pack: {
        type: "object",
        additionalProperties: false,
        required: ["ingredients", "allergen_statement", "may_contain_statement", "veg_mark", "claims", "best_before", "mfg_date"],
        properties: {
          ingredients: read,
          allergen_statement: read,
          may_contain_statement: read,
          veg_mark: { type: "string", enum: ["green", "brown", "none", "unreadable"] },
          claims: { type: "array", items: { type: "object", additionalProperties: false, required: ["text", "legible"], properties: { text: { type: "string" }, legible: { type: "boolean" } } } },
          best_before: read,
          mfg_date: read,
        },
      },
    },
  },
};

export type ExtractCallResult =
  | { ok: true; output: ExtractionToolOutput; model: string }
  | { ok: false; reason: "timeout" | "provider" | "refusal" | "no_tool_call" | "invalid_output" };

export async function extractLabel(images: LabelImage[], focus?: readonly string[]): Promise<ExtractCallResult> {
  const client = new Anthropic({ timeout: EXTRACT_TIMEOUT_MS, maxRetries: 0 });
  let msg: Anthropic.Beta.BetaMessage;
  try {
    msg = await client.beta.messages.create({
      model: claudeModel(),
      max_tokens: 4096,
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      system: SYSTEM,
      tools: [TOOL],
      tool_choice: { type: "auto" },
      messages: [
        {
          role: "user",
          content: [
            ...images.flatMap((i): Anthropic.Beta.BetaContentBlockParam[] => [
              { type: "text", text: SLOT_NAME[i.slot] },
              { type: "image", source: { type: "base64", media_type: i.type, data: Buffer.from(i.bytes).toString("base64") } },
            ]),
            { type: "text", text: focus?.length ? `${secondReadText(focus)} Use the record_label tool.` : "Transcribe this packet with the record_label tool." },
          ],
        },
      ],
    });
  } catch (e) {
    if (e instanceof Anthropic.APIConnectionTimeoutError) return { ok: false, reason: "timeout" };
    return { ok: false, reason: "provider" }; // never log the image or label text
  }
  if (msg.stop_reason === "refusal") return { ok: false, reason: "refusal" };
  const call = msg.content.find((b): b is Anthropic.Beta.BetaToolUseBlock => b.type === "tool_use" && b.name === "record_label");
  if (!call) return { ok: false, reason: "no_tool_call" };
  const parsed = ExtractionToolOutputZ.safeParse(call.input);
  if (!parsed.success) return { ok: false, reason: "invalid_output" };
  return { ok: true, output: parsed.data, model: msg.model };
}
