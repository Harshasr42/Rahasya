// WhatsApp Cloud API core (pure). Docs checked 2026-12-06: developers.facebook.com Graph webhooks "getting started"
// (X-Hub-Signature-256 = "sha256=" + SHA256 signature of the payload with the App Secret), WhatsApp messages webhook
// reference (entry[].changes[].value.messages[], type "text" | "audio", audio.id / mime_type / voice), service
// messages (24-hour customer service window). Phone numbers are never logged; audio is never stored.
import { createHmac, timingSafeEqual } from "node:crypto";
import { z } from "zod";
import { checkBarcode } from "@/products/barcode";

/** Constant-time check of the X-Hub-Signature-256 header against HMAC-SHA256(rawBody, appSecret). */
export function verifySignature(rawBody: string, header: string | null, appSecret: string): boolean {
  if (!header || !header.startsWith("sha256=") || !appSecret) return false;
  const given = Buffer.from(header.slice(7), "hex");
  const want = createHmac("sha256", appSecret).update(rawBody, "utf8").digest();
  return given.length === want.length && timingSafeEqual(given, want);
}

const MessageZ = z.object({
  from: z.string().optional(),
  id: z.string(),
  timestamp: z.string(),
  type: z.string(),
  text: z.object({ body: z.string() }).optional(),
  audio: z.object({ id: z.string(), mime_type: z.string().optional(), voice: z.boolean().optional() }).optional(),
});
const PayloadZ = z.object({
  object: z.literal("whatsapp_business_account"),
  entry: z.array(z.object({ changes: z.array(z.object({ field: z.string(), value: z.object({ messages: z.array(MessageZ).optional() }).passthrough() })) })),
});

export type Inbound =
  | { id: string; from: string; at: number; kind: "text"; text: string }
  | { id: string; from: string; at: number; kind: "audio"; mediaId: string; mime: string | null }
  | { id: string; from: string; at: number; kind: "unsupported" };

/** Incoming user messages only (statuses and other fields are ignored). Unknown shapes → []. */
export function parseInbound(body: unknown): Inbound[] {
  const p = PayloadZ.safeParse(body);
  if (!p.success) return [];
  const out: Inbound[] = [];
  for (const e of p.data.entry)
    for (const c of e.changes) {
      if (c.field !== "messages") continue;
      for (const m of c.value.messages ?? []) {
        if (!m.from) continue; // username-only users: no number to reply to in this version
        const base = { id: m.id, from: m.from, at: Number(m.timestamp) * 1000 };
        if (m.type === "text" && m.text) out.push({ ...base, kind: "text", text: m.text.body.slice(0, 1000) });
        else if (m.type === "audio" && m.audio) out.push({ ...base, kind: "audio", mediaId: m.audio.id, mime: m.audio.mime_type ?? null });
        else out.push({ ...base, kind: "unsupported" });
      }
    }
  return out;
}

/** Free-form replies are only allowed inside the 24-hour customer service window. */
export const WINDOW_MS = 24 * 60 * 60 * 1000;
export const withinWindow = (messageAt: number, now: number) => Number.isFinite(messageAt) && now - messageAt >= -60_000 && now - messageAt < WINDOW_MS;

export type Intent =
  | { k: "lookup"; barcode: string }
  | { k: "portion"; barcode: string; grams: string }
  | { k: "compare"; a: string; b: string }
  | { k: "help" };

const KN_DIGITS = "೦೧೨೩೪೫೬೭೮೯";
/** Spoken digits often come back separated ("8 9 0 9 …"); Kannada digits are normalised to ASCII. */
export function normaliseTranscript(s: string): string {
  return s
    .replace(/[೦-೯]/g, (d) => String(KN_DIGITS.indexOf(d)))
    // Only runs of single spoken digits ("8 9 0 9 …") are joined, so "8909106018327 30 g" keeps its amount.
    .replace(/(?<!\d)\d(?:[\s-]\d(?!\d)){3,}/g, (run) => run.replace(/[\s-]/g, ""));
}

/** Deterministic intent parser: barcode(s) and an optional amount in g/ml (English or Kannada "ಗ್ರಾಂ"). */
export function parseIntent(raw: string): Intent {
  const s = normaliseTranscript(raw);
  const codes = [...s.matchAll(/\d{8,14}/g)].map((m) => m[0]).filter((c) => checkBarcode(c).kind === "gtin");
  if (codes.length >= 2) return { k: "compare", a: codes[0], b: codes[1] };
  if (codes.length === 1) {
    const rest = s.replace(codes[0], " ");
    const g = /(\d{1,4}(?:\.\d{1,2})?)\s*(g|gm|gram|grams|grams?|ml|ಗ್ರಾಂ|ಗ್ರಾಮ್)\b/i.exec(rest) ?? /(\d{1,4}(?:\.\d{1,2})?)\s*(ಗ್ರಾಂ|ಗ್ರಾಮ್)/.exec(rest);
    return g ? { k: "portion", barcode: codes[0], grams: g[1] } : { k: "lookup", barcode: codes[0] };
  }
  return { k: "help" };
}
