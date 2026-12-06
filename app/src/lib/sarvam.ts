// Sarvam AI (docs.sarvam.ai, checked 2026-12-06): POST https://api.sarvam.ai/speech-to-text (multipart: file, model
// "saaras:v4", language_code "kn-IN"; header api-subscription-key; response .transcript) and POST
// https://api.sarvam.ai/text-to-speech (JSON: text ≤ 2500 chars, language_code "kn-IN", model "bulbul:v3",
// output_audio_codec "opus" at 16000 Hz; response .audios[] base64). Server-only; audio is never stored or logged.
import "server-only";

const BASE = "https://api.sarvam.ai";
const TIMEOUT = 15_000;
export const sarvamConfigured = () => Boolean(process.env.SARVAM_API_KEY);

export async function sarvamStt(bytes: Uint8Array, mime: string): Promise<string | null> {
  const key = process.env.SARVAM_API_KEY;
  if (!key) return null;
  const form = new FormData();
  form.set("file", new Blob([bytes.slice().buffer], { type: mime.split(";")[0] }), "voice.ogg");
  form.set("model", "saaras:v4");
  form.set("language_code", "kn-IN");
  try {
    const res = await fetch(`${BASE}/speech-to-text`, { method: "POST", headers: { "api-subscription-key": key }, body: form, signal: AbortSignal.timeout(TIMEOUT) });
    if (!res.ok) return null;
    const body = (await res.json().catch(() => null)) as { transcript?: unknown } | null;
    return typeof body?.transcript === "string" && body.transcript.trim() ? body.transcript.slice(0, 1000) : null;
  } catch {
    return null;
  }
}

export async function sarvamTts(text: string): Promise<Uint8Array | null> {
  const key = process.env.SARVAM_API_KEY;
  if (!key || !text.trim()) return null;
  try {
    const res = await fetch(`${BASE}/text-to-speech`, {
      method: "POST",
      headers: { "api-subscription-key": key, "Content-Type": "application/json" },
      signal: AbortSignal.timeout(TIMEOUT),
      body: JSON.stringify({ text: text.slice(0, 2500), language_code: "kn-IN", model: "bulbul:v3", output_audio_codec: "opus", speech_sample_rate: 16000 }),
    });
    if (!res.ok) return null;
    const body = (await res.json().catch(() => null)) as { audios?: unknown } | null;
    if (!Array.isArray(body?.audios) || !body.audios.length) return null;
    return new Uint8Array(Buffer.from(body.audios.join(""), "base64"));
  } catch {
    return null;
  }
}
