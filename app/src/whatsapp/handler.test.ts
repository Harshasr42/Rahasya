import { describe, expect, it } from "vitest";
import { handleInbound, type WaDeps } from "./handler";
import type { Inbound } from "./core";
import type { WaProduct } from "./reply";
import { rec } from "@/nutrition/testkit";

const NOW = Date.UTC(2026, 11, 6, 10);
const boost: WaProduct = { name: "Boost", brand: "Boost", source: "open_food_facts", nutrients: [
  rec({ nutrientId: "total_sugars", declaredValue: "35", declaredUnit: "g", basis: "per_100g", source: "open_food_facts", extractionState: "external_record" }),
  rec({ nutrientId: "sodium", declaredValue: "480", declaredUnit: "mg", basis: "per_100g", source: "open_food_facts", extractionState: "external_record" }),
] };
const choco: WaProduct = { ...boost, name: "Choco", nutrients: [rec({ nutrientId: "total_sugars", declaredValue: "50", declaredUnit: "g", basis: "per_100g", source: "open_food_facts", extractionState: "external_record" })] };

function deps(over: Partial<WaDeps> = {}) {
  const sent: { to: string; body?: string; voice?: number }[] = [];
  const seen = new Set<string>();
  const d: WaDeps = {
    now: () => NOW,
    firstTime: (id) => (seen.has(id) ? false : (seen.add(id), true)),
    allow: () => true,
    download: async () => ({ bytes: new Uint8Array([1, 2, 3]), mime: "audio/ogg; codecs=opus" }),
    stt: async () => "8 9 0 9 1 0 6 0 1 8 3 2 7 30 ಗ್ರಾಂ",
    tts: async () => new Uint8Array([9]),
    lookup: async (c) => (c === "8909106018327" ? boost : c === "7622202818332" ? choco : "not_found"),
    sendText: async (to, body) => (sent.push({ to, body }), true),
    sendVoice: async (to, ogg) => (sent.push({ to, voice: ogg.length }), true),
    ...over,
  };
  return { d, sent };
}
const audio: Inbound = { id: "w1", from: "919800000001", at: NOW - 5000, kind: "audio", mediaId: "M1", mime: "audio/ogg; codecs=opus" };
const textMsg = (t: string, id = "w2"): Inbound => ({ id, from: "919800000001", at: NOW - 5000, kind: "text", text: t });

describe("WhatsApp voice assistant (fixture-tested — not yet live)", () => {
  it("voice note → Sarvam STT → portion intent → engine → Kannada + English text, then a Kannada voice note", async () => {
    const { d, sent } = deps();
    const r = await handleInbound(audio, d);
    expect(r.outcome).toBe("replied");
    expect(r.voice).toBe(true);
    expect(sent[0].body).toContain("30 g ನಲ್ಲಿ");
    expect(sent[0].body).toContain("ಸಕ್ಕರೆ 10.5 g"); // 35 g/100 g × 30 g, by the engine
    expect(sent[0].body).toContain("In 30 g");
    expect(sent[1]).toEqual({ to: "919800000001", voice: 1 });
  });
  it("a retried delivery (same message id) is handled once", async () => {
    const { d, sent } = deps();
    await handleInbound(textMsg("8909106018327"), d);
    expect((await handleInbound(textMsg("8909106018327"), d)).outcome).toBe("duplicate");
    expect(sent).toHaveLength(1);
  });
  it("outside the 24-hour window → no free-form reply", async () => {
    const { d, sent } = deps();
    expect((await handleInbound({ ...textMsg("x"), at: NOW - 25 * 3600_000 }, d)).outcome).toBe("outside_window");
    expect(sent).toHaveLength(0);
  });
  it("per-number rate limit", async () => {
    const { d, sent } = deps({ allow: () => false });
    expect((await handleInbound(textMsg("8909106018327"), d)).outcome).toBe("rate_limited");
    expect(sent[0].body).toContain("wait a minute");
  });
  it("unreadable voice note → asks again, no lookup", async () => {
    let looked = false;
    const { d, sent } = deps({ stt: async () => null, lookup: async () => ((looked = true), "not_found") });
    await handleInbound(audio, d);
    expect(looked).toBe(false);
    expect(sent[0].body).toContain("couldn't understand");
  });
  it("text lookup, per 100 g, with the source stated", async () => {
    const { d, sent } = deps();
    await handleInbound(textMsg("8909106018327"), d);
    expect(sent[0].body).toMatch(/Per 100 g: sugar 35.0 g, sodium 480 mg/);
    expect(sent[0].body).toContain("not checked against your packet");
  });
  it("two barcodes → compare per nutrient, missing values say so, no overall winner", async () => {
    const { d, sent } = deps();
    await handleInbound(textMsg("8909106018327 vs 7622202818332"), d);
    expect(sent[0].body).toContain("sugar 35.0 g vs 50.0 g");
    expect(sent[0].body).toContain("sodium: can't compare");
    expect(sent[0].body).toContain("No overall winner");
  });
  it("not found and unavailable keep their own meaning", async () => {
    const a = deps();
    await handleInbound(textMsg("8902579000738"), a.d);
    expect(a.sent[0].body).toContain("No exact match");
    const b = deps({ lookup: async () => "unavailable" });
    await handleInbound(textMsg("8909106018327"), b.d);
    expect(b.sent[0].body).toContain("didn't answer");
  });
  it("Kannada and English replies carry identical numbers", async () => {
    const { d } = deps();
    const r = await handleInbound(textMsg("8909106018327 30 g"), d);
    const nums = (s: string) => (s.match(/\d+(\.\d+)?/g) ?? []).sort();
    expect(nums(r.reply!.kn)).toEqual(nums(r.reply!.en.replace("In ", "")));
  });
  it("an unsure identity is never read out: the user is sent to the app", async () => {
    const { d, sent } = deps({ lookup: async () => "unsure" });
    await handleInbound(textMsg("8909106018327"), d);
    expect(sent[0].body).toContain("can't be sure");
    expect(sent[0].body).not.toContain("Boost");
  });
});
