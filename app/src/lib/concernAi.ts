// Gemini draft for Rahasya Connect. Server-only. Receives ONLY the confirmed summary lines and the user's own text
// (no family, health or account data). The route guards the output; on any failure the template is used.
import "server-only";
import { geminiConfigured, geminiModels } from "./gemini";

const BASE = "https://generativelanguage.googleapis.com/v1beta/models";
const TIMEOUT_MS = 12_000;
export const CONCERN_SYSTEM = `You help a shopper in India write a short, polite concern to a Food Safety Officer about a packaged food.
Rules — follow every one:
- Use ONLY the facts and the shopper's own words given. Do not add any fact, number, date, name or batch.
- Never say the complaint was submitted, filed or registered; never promise an outcome; no threats or legal words.
- No verdicts: never say unsafe, toxic, dangerous, poisonous or fraud. Describe what the shopper observed.
- 80 to 180 words, plain English, first person. Return JSON {"draft": "..."}.`;

export type ConcernAiResult = { ok: true; draft: string; model: string } | { ok: false; reason: "not_configured" | "timeout" | "provider" | "invalid_output" };

export async function concernDraftAi(facts: string[], categoryLabel: string): Promise<ConcernAiResult> {
  if (!geminiConfigured()) return { ok: false, reason: "not_configured" };
  const model = geminiModels()[0];
  let res: Response;
  try {
    res = await fetch(`${BASE}/${encodeURIComponent(model)}:generateContent`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-goog-api-key": process.env.GEMINI_API_KEY! },
      signal: AbortSignal.timeout(TIMEOUT_MS),
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: CONCERN_SYSTEM }] },
        contents: [{ role: "user", parts: [{ text: `Concern type: ${categoryLabel}\nFacts:\n${facts.join("\n")}` }] }],
        generationConfig: { responseMimeType: "application/json", responseSchema: { type: "OBJECT", required: ["draft"], properties: { draft: { type: "STRING" } } }, temperature: 0.2 },
      }),
    });
  } catch (e) {
    return { ok: false, reason: (e as Error).name === "TimeoutError" ? "timeout" : "provider" };
  }
  if (!res.ok) return { ok: false, reason: "provider" };
  const body = (await res.json().catch(() => null)) as { candidates?: { content?: { parts?: { text?: string }[] } }[]; modelVersion?: string } | null;
  try {
    const out = JSON.parse(body?.candidates?.[0]?.content?.parts?.map((p) => p.text ?? "").join("") ?? "") as { draft?: unknown };
    return typeof out.draft === "string" ? { ok: true, draft: out.draft, model: body?.modelVersion ?? model } : { ok: false, reason: "invalid_output" };
  } catch {
    return { ok: false, reason: "invalid_output" };
  }
}
