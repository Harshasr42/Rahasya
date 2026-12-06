// One inbound WhatsApp message → one reply. Pure orchestration with injected services (download, Sarvam STT/TTS,
// lookup, send), so the whole flow is fixture-tested. Rules: dedupe by message id (Meta retries), per-sender rate
// limit, only reply inside the 24-hour window, audio is processed in memory and never stored, numbers never logged.
import { parseIntent, withinWindow, type Inbound } from "./core";
import { compareReply, DIDNT_HEAR, HELP, lookupReply, NOT_FOUND, SLOW_DOWN, UNAVAILABLE, UNSURE, type Reply, type WaProduct } from "./reply";

export interface WaDeps {
  now(): number;
  /** True the first time a message id is seen. */
  firstTime(id: string): boolean;
  allow(from: string): boolean;
  download(mediaId: string): Promise<{ bytes: Uint8Array; mime: string } | null>;
  stt(bytes: Uint8Array, mime: string): Promise<string | null>;
  tts(text: string): Promise<Uint8Array | null>;
  lookup(barcode: string): Promise<WaProduct | "not_found" | "unavailable" | "unsure">;
  sendText(to: string, body: string): Promise<boolean>;
  sendVoice(to: string, ogg: Uint8Array): Promise<boolean>;
}

export type Outcome = "duplicate" | "outside_window" | "rate_limited" | "unsupported" | "replied" | "reply_failed";

const text = (r: Reply) => `${r.kn}\n\n${r.en}`;

export async function handleInbound(m: Inbound, d: WaDeps): Promise<{ outcome: Outcome; reply?: Reply; voice?: boolean }> {
  if (!d.firstTime(m.id)) return { outcome: "duplicate" };
  if (!withinWindow(m.at, d.now())) return { outcome: "outside_window" };
  if (!d.allow(m.from)) {
    await d.sendText(m.from, text(SLOW_DOWN));
    return { outcome: "rate_limited", reply: SLOW_DOWN };
  }
  if (m.kind === "unsupported") {
    const ok = await d.sendText(m.from, text(HELP));
    return { outcome: ok ? "unsupported" : "reply_failed", reply: HELP };
  }
  let said: string | null;
  if (m.kind === "audio") {
    const media = await d.download(m.mediaId);
    said = media ? await d.stt(media.bytes, media.mime) : null; // bytes go out of scope here: never stored
    if (!said) {
      const ok = await d.sendText(m.from, text(DIDNT_HEAR));
      return { outcome: ok ? "replied" : "reply_failed", reply: DIDNT_HEAR };
    }
  } else said = m.text;

  const intent = parseIntent(said);
  let reply: Reply;
  if (intent.k === "help") reply = HELP;
  else if (intent.k === "compare") {
    const [a, b] = await Promise.all([d.lookup(intent.a), d.lookup(intent.b)]);
    reply = a === "unavailable" || b === "unavailable" ? UNAVAILABLE : a === "not_found" || b === "not_found" ? NOT_FOUND : a === "unsure" || b === "unsure" ? UNSURE : compareReply(a, b);
  } else {
    const p = await d.lookup(intent.barcode);
    reply = p === "unavailable" ? UNAVAILABLE : p === "not_found" ? NOT_FOUND : p === "unsure" ? UNSURE : lookupReply(p, intent.k === "portion" ? intent.grams : undefined);
  }
  const ok = await d.sendText(m.from, text(reply));
  // A voice note back when they spoke to us (Kannada audio of the same deterministic text). Text always goes first.
  let voice = false;
  if (ok && m.kind === "audio") {
    const audio = await d.tts(reply.kn);
    voice = audio ? await d.sendVoice(m.from, audio) : false;
  }
  return { outcome: ok ? "replied" : "reply_failed", reply, voice };
}
