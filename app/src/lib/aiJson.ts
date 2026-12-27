// One small AI call that returns JSON in a fixed shape: Gemini when configured, else Claude (the same choice as label
// reading, extractor.ts). For copying text and naming things only: no caller lets it calculate. Nothing sent is logged.
import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import type { z } from "zod";
import { claudeModel } from "./claude";
import { extractProvider } from "./extractor";
import { geminiModels } from "./gemini";
import type { ImageType } from "./upload";

export type JsonSchema = { type: string | string[]; properties?: Record<string, JsonSchema>; required?: string[]; items?: JsonSchema; enum?: string[]; additionalProperties?: false };
export type AiPart = { text: string } | { image: { bytes: Uint8Array; type: ImageType } };
export type AiJsonResult<T> = { ok: true; output: T } | { ok: false; reason: "not_configured" | "timeout" | "provider" | "refusal" | "invalid_output" };

/** JSON Schema → Gemini's OpenAPI subset. */
function gemini(s: JsonSchema): object {
  const types = [s.type].flat();
  return {
    type: types.find((t) => t !== "null")!.toUpperCase(),
    ...(types.includes("null") ? { nullable: true } : {}),
    ...(s.enum ? { enum: s.enum } : {}),
    ...(s.required ? { required: s.required } : {}),
    ...(s.items ? { items: gemini(s.items) } : {}),
    ...(s.properties ? { properties: Object.fromEntries(Object.entries(s.properties).map(([k, v]) => [k, gemini(v)])) } : {}),
  };
}

async function callGemini(system: string, parts: AiPart[], schema: JsonSchema, timeoutMs: number): Promise<AiJsonResult<unknown>> {
  let res: Response;
  try {
    res = await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(geminiModels()[0])}:generateContent`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "x-goog-api-key": process.env.GEMINI_API_KEY! },
      signal: AbortSignal.timeout(timeoutMs),
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: system }] },
        contents: [{ role: "user", parts: parts.map((p) => ("text" in p ? p : { inline_data: { mime_type: p.image.type, data: Buffer.from(p.image.bytes).toString("base64") } })) }],
        generationConfig: { responseMimeType: "application/json", responseSchema: gemini(schema), temperature: 0 },
      }),
    });
  } catch (e) {
    return { ok: false, reason: (e as Error).name === "TimeoutError" ? "timeout" : "provider" };
  }
  if (!res.ok) return { ok: false, reason: "provider" }; // the body may echo the request: never logged
  const body = (await res.json().catch(() => null)) as { candidates?: { content?: { parts?: { text?: string }[] }; finishReason?: string }[]; promptFeedback?: { blockReason?: string } } | null;
  const c = body?.candidates?.[0];
  if (body?.promptFeedback?.blockReason || c?.finishReason === "SAFETY" || c?.finishReason === "PROHIBITED_CONTENT") return { ok: false, reason: "refusal" };
  try {
    return { ok: true, output: JSON.parse(c?.content?.parts?.map((p) => p.text ?? "").join("") ?? "") };
  } catch {
    return { ok: false, reason: "invalid_output" };
  }
}

async function callClaude(system: string, parts: AiPart[], schema: JsonSchema, timeoutMs: number): Promise<AiJsonResult<unknown>> {
  try {
    const msg = await new Anthropic({ timeout: timeoutMs, maxRetries: 0 }).beta.messages.create({
      model: claudeModel(),
      max_tokens: 2048,
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      system: `${system}\nCall the answer tool exactly once.`,
      tools: [{ name: "answer", description: "Return the result.", strict: true, input_schema: schema as Anthropic.Beta.BetaTool.InputSchema }],
      tool_choice: { type: "auto" },
      messages: [{ role: "user", content: parts.map((p): Anthropic.Beta.BetaContentBlockParam => ("text" in p ? { type: "text", text: p.text } : { type: "image", source: { type: "base64", media_type: p.image.type, data: Buffer.from(p.image.bytes).toString("base64") } })) }],
    });
    if (msg.stop_reason === "refusal") return { ok: false, reason: "refusal" };
    const call = msg.content.find((b): b is Anthropic.Beta.BetaToolUseBlock => b.type === "tool_use" && b.name === "answer");
    return call ? { ok: true, output: call.input } : { ok: false, reason: "invalid_output" };
  } catch (e) {
    return { ok: false, reason: e instanceof Anthropic.APIConnectionTimeoutError ? "timeout" : "provider" };
  }
}

export async function aiJson<T>(o: { system: string; parts: AiPart[]; schema: JsonSchema; shape: z.ZodType<T>; timeoutMs: number }): Promise<AiJsonResult<T>> {
  const provider = extractProvider();
  if (!provider) return { ok: false, reason: "not_configured" };
  const r = await (provider === "gemini" ? callGemini : callClaude)(o.system, o.parts, o.schema, o.timeoutMs);
  if (!r.ok) return r;
  const parsed = o.shape.safeParse(r.output);
  return parsed.success ? { ok: true, output: parsed.data } : { ok: false, reason: "invalid_output" };
}
