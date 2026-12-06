// WhatsApp Cloud API client (developers.facebook.com docs, checked 2026-12-06; examples use Graph v27.0).
// Media: GET /{media-id} → { url } (valid 5 min) → GET url with the Bearer token. Send: POST /{phone-number-id}/messages
// (type text, or type audio with an uploaded media id and voice: true — voice notes must be Ogg/Opus).
// Upload: POST /{phone-number-id}/media (multipart: messaging_product, file, type). Server-only; never logs numbers.
import "server-only";

const ver = () => process.env.WHATSAPP_GRAPH_VERSION || "v27.0";
const G = () => `https://graph.facebook.com/${ver()}`;
const token = () => process.env.WHATSAPP_TOKEN ?? "";
const phoneId = () => process.env.WHATSAPP_PHONE_NUMBER_ID ?? "";
const TIMEOUT = 10_000;
const MAX_AUDIO = 16 * 1024 * 1024;

export const whatsappConfigured = () => Boolean(token() && phoneId() && process.env.WHATSAPP_APP_SECRET && process.env.WHATSAPP_VERIFY_TOKEN);

export async function downloadMedia(mediaId: string): Promise<{ bytes: Uint8Array; mime: string } | null> {
  try {
    const meta = await fetch(`${G()}/${encodeURIComponent(mediaId)}`, { headers: { Authorization: `Bearer ${token()}` }, signal: AbortSignal.timeout(TIMEOUT) });
    if (!meta.ok) return null;
    const m = (await meta.json()) as { url?: string; mime_type?: string; file_size?: number };
    if (!m.url || (m.file_size ?? 0) > MAX_AUDIO) return null;
    const res = await fetch(m.url, { headers: { Authorization: `Bearer ${token()}` }, signal: AbortSignal.timeout(TIMEOUT) });
    if (!res.ok) return null;
    const buf = new Uint8Array(await res.arrayBuffer());
    return buf.byteLength > MAX_AUDIO ? null : { bytes: buf, mime: m.mime_type ?? res.headers.get("content-type") ?? "audio/ogg" };
  } catch {
    return null;
  }
}

async function post(path: string, body: BodyInit, json: boolean): Promise<Response | null> {
  try {
    return await fetch(`${G()}/${phoneId()}/${path}`, {
      method: "POST",
      headers: { Authorization: `Bearer ${token()}`, ...(json ? { "Content-Type": "application/json" } : {}) },
      body,
      signal: AbortSignal.timeout(TIMEOUT),
    });
  } catch {
    return null;
  }
}

export async function sendText(to: string, text: string): Promise<boolean> {
  const res = await post("messages", JSON.stringify({ messaging_product: "whatsapp", recipient_type: "individual", to, type: "text", text: { body: text.slice(0, 4096) } }), true);
  return !!res?.ok;
}

export async function sendVoice(to: string, ogg: Uint8Array): Promise<boolean> {
  const form = new FormData();
  form.set("messaging_product", "whatsapp");
  form.set("type", "audio/ogg");
  form.set("file", new Blob([ogg.slice().buffer], { type: "audio/ogg" }), "reply.ogg");
  const up = await post("media", form, false);
  if (!up?.ok) return false;
  const { id } = (await up.json().catch(() => ({}))) as { id?: string };
  if (!id) return false;
  const res = await post("messages", JSON.stringify({ messaging_product: "whatsapp", recipient_type: "individual", to, type: "audio", audio: { id, voice: true } }), true);
  return !!res?.ok;
}
