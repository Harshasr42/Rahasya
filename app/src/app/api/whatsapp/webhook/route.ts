// WhatsApp voice assistant webhook. FIXTURE-TESTED — NOT YET LIVE until tested with the real Meta test number.
// GET: Meta's verification (hub.mode=subscribe, hub.verify_token, hub.challenge → echo the challenge).
// POST: X-Hub-Signature-256 checked on the RAW body before anything else (401 otherwise); 200 at once, and the
// messages are handled after the response (next/server `after`). Dedupe by message id, per-number rate limit,
// 24-hour window, no audio stored, phone numbers never logged.
import { after } from "next/server";
import { createHash } from "node:crypto";
import { lookupBarcode } from "@/lib/off";
import { memoryHitIp } from "@/lib/server";
import { sarvamStt, sarvamTts } from "@/lib/sarvam";
import { downloadMedia, sendText, sendVoice, whatsappConfigured } from "@/lib/whatsappApi";
import { parseInbound, verifySignature } from "@/whatsapp/core";
import { handleInbound, type WaDeps } from "@/whatsapp/handler";

export const maxDuration = 60;

const seen = new Map<string, number>();
function firstTime(id: string): boolean {
  const now = Date.now();
  if (seen.size > 5000) for (const [k, t] of seen) if (now - t > 86_400_000) seen.delete(k);
  if (seen.has(id)) return false;
  seen.set(id, now);
  return true;
}
/** Rate-limit key: a hash of the number, so the number itself is never a map key or a log line. */
const numberKey = (from: string) => createHash("sha256").update(`wa:${from}`).digest("hex").slice(0, 24);

const deps: WaDeps = {
  now: () => Date.now(),
  firstTime,
  allow: (from) => memoryHitIp(numberKey(from), "wa_number", 60, 6),
  download: downloadMedia,
  stt: sarvamStt,
  tts: sarvamTts,
  async lookup(code) {
    const r = await lookupBarcode(code);
    if (r.kind === "not_found") return "not_found";
    if ((r.kind === "ok" || r.kind === "incomplete") && r.data) return { name: r.data.product.name, brand: r.data.product.brand, nutrients: r.data.nutrients, source: "open_food_facts" };
    return r.kind === "unrecognised_schema" ? "not_found" : "unavailable";
  },
  sendText,
  sendVoice,
};

export async function GET(req: Request): Promise<Response> {
  const u = new URL(req.url);
  const expected = process.env.WHATSAPP_VERIFY_TOKEN;
  if (expected && u.searchParams.get("hub.mode") === "subscribe" && u.searchParams.get("hub.verify_token") === expected) {
    return new Response(u.searchParams.get("hub.challenge") ?? "", { status: 200, headers: { "Content-Type": "text/plain" } });
  }
  return new Response("Forbidden", { status: 403 });
}

export async function POST(req: Request): Promise<Response> {
  if (!whatsappConfigured()) return new Response("Not configured", { status: 503 });
  const raw = await req.text();
  if (raw.length > 256 * 1024) return new Response("Too large", { status: 413 });
  if (!verifySignature(raw, req.headers.get("x-hub-signature-256"), process.env.WHATSAPP_APP_SECRET!)) return new Response("Bad signature", { status: 401 });
  let body: unknown;
  try {
    body = JSON.parse(raw);
  } catch {
    return new Response("Bad JSON", { status: 400 });
  }
  const messages = parseInbound(body);
  after(async () => {
    for (const m of messages) {
      try {
        const r = await handleInbound(m, deps);
        console.info(JSON.stringify({ route: "wa", outcome: r.outcome, kind: m.kind, voice: r.voice ?? false })); // no number, no text
      } catch {
        console.error(JSON.stringify({ route: "wa", outcome: "error" }));
      }
    }
  });
  return new Response("OK", { status: 200 });
}
