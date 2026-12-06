// Gemini call for bill insights. Server-only. Receives ONLY deterministic facts (no customer data, no prices).
import "server-only";
import { INSIGHT_KINDS } from "@/retail/billInsights";
import { factLine, type BillFact } from "@/retail/billFacts";
import { geminiConfigured, geminiModels } from "./gemini";

const BASE = "https://generativelanguage.googleapis.com/v1beta/models";
const TIMEOUT_MS = 12_000;

export const BILL_SYSTEM = `You write a short, plain summary of a grocery bill's nutrition for a shopper in India.
Rules — follow every one:
- Use ONLY the numbered facts given. Each insight must cite the fact ids it uses in fact_ids.
- Never do arithmetic and never write a number that is not printed in a cited fact.
- Never name a product that is not in a cited fact.
- No health claims and no judging words: never say safe, unsafe, healthy, unhealthy, healthier, good, bad, avoid, verified.
- kind must truthfully describe the cited facts: top_sugar_source / top_sodium_source / top_saturated_fat_source must cite the item with the highest amount for that nutrient; missing_data cites a missing fact; suspicious_record cites an inconsistent-record fact; basket_total cites a bill-total fact (and must say it is partial when items are missing).
- Write natural, friendly sentences for a shopper: never copy fact ids, underscores or the fact wording; say "sugar", "sodium", "saturated fat".
- Write 2 to 4 insights, each one sentence under 25 words. text_en in simple English; text_kn the same sentence in simple Kannada (keep numbers and units exactly as in English).`;

const SCHEMA = {
  type: "OBJECT",
  required: ["insights"],
  properties: {
    insights: {
      type: "ARRAY",
      items: {
        type: "OBJECT",
        required: ["kind", "text_en", "text_kn", "fact_ids"],
        properties: {
          kind: { type: "STRING", enum: [...INSIGHT_KINDS] },
          text_en: { type: "STRING" },
          text_kn: { type: "STRING", nullable: true },
          fact_ids: { type: "ARRAY", items: { type: "STRING" } },
        },
      },
    },
  },
};

export type BillAiResult = { ok: true; output: unknown; model: string } | { ok: false; reason: "not_configured" | "timeout" | "provider" | "invalid_output" };

export async function billInsightsAi(facts: BillFact[]): Promise<BillAiResult> {
  if (!geminiConfigured()) return { ok: false, reason: "not_configured" };
  const model = geminiModels()[0];
  let res: Response;
  try {
    res = await fetch(`${BASE}/${encodeURIComponent(model)}:generateContent`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-goog-api-key": process.env.GEMINI_API_KEY! },
      signal: AbortSignal.timeout(TIMEOUT_MS),
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: BILL_SYSTEM }] },
        contents: [{ role: "user", parts: [{ text: `Facts:\n${facts.map(factLine).join("\n")}` }] }],
        generationConfig: { responseMimeType: "application/json", responseSchema: SCHEMA, temperature: 0.2 },
      }),
    });
  } catch (e) {
    return { ok: false, reason: (e as Error).name === "TimeoutError" ? "timeout" : "provider" };
  }
  if (!res.ok) return { ok: false, reason: "provider" };
  const body = (await res.json().catch(() => null)) as { candidates?: { content?: { parts?: { text?: string }[] } }[]; modelVersion?: string } | null;
  const text = body?.candidates?.[0]?.content?.parts?.map((p) => p.text ?? "").join("") ?? "";
  try {
    return { ok: true, output: JSON.parse(text), model: body?.modelVersion ?? model };
  } catch {
    return { ok: false, reason: "invalid_output" };
  }
}
