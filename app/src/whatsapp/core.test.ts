import { describe, expect, it } from "vitest";
import { createHmac } from "node:crypto";
import { normaliseTranscript, parseInbound, parseIntent, verifySignature, withinWindow } from "./core";

const SECRET = "test-app-secret";
const sign = (b: string) => `sha256=${createHmac("sha256", SECRET).update(b).digest("hex")}`;
// Shape from the WhatsApp messages webhook reference (audio + text), with test values.
const payload = {
  object: "whatsapp_business_account",
  entry: [{ id: "WABA", changes: [{ field: "messages", value: { messaging_product: "whatsapp", metadata: { phone_number_id: "PNID" }, messages: [
    { from: "919800000001", id: "wamid.A", timestamp: "1765000000", type: "audio", audio: { id: "MEDIA1", mime_type: "audio/ogg; codecs=opus", voice: true } },
    { from: "919800000001", id: "wamid.B", timestamp: "1765000001", type: "text", text: { body: "8909106018327" } },
    { from: "919800000001", id: "wamid.C", timestamp: "1765000002", type: "image" },
  ] } }] }],
};

describe("X-Hub-Signature-256", () => {
  const body = JSON.stringify(payload);
  it("accepts the right signature", () => expect(verifySignature(body, sign(body), SECRET)).toBe(true));
  it("rejects a bad signature, a missing header, a changed body and a missing secret", () => {
    expect(verifySignature(body, "sha256=" + "0".repeat(64), SECRET)).toBe(false);
    expect(verifySignature(body, null, SECRET)).toBe(false);
    expect(verifySignature(body + " ", sign(body), SECRET)).toBe(false);
    expect(verifySignature(body, sign(body), "")).toBe(false);
  });
});

describe("parseInbound", () => {
  it("reads audio, text and unsupported messages", () => {
    const m = parseInbound(payload);
    expect(m.map((x) => x.kind)).toEqual(["audio", "text", "unsupported"]);
    expect(m[0]).toMatchObject({ mediaId: "MEDIA1", mime: "audio/ogg; codecs=opus", at: 1765000000000 });
  });
  it("ignores other objects and status-only payloads", () => {
    expect(parseInbound({ object: "page", entry: [] })).toEqual([]);
    expect(parseInbound({ object: "whatsapp_business_account", entry: [{ changes: [{ field: "messages", value: { statuses: [{}] } }] }] })).toEqual([]);
  });
});

describe("24-hour window", () => {
  const now = Date.UTC(2026, 11, 6);
  it.each([
    [now - 1000, true],
    [now - 23.9 * 3600_000, true],
    [now - 24 * 3600_000, false],
    [NaN, false],
  ])("%s → %s", (at, ok) => expect(withinWindow(at, now)).toBe(ok));
});

describe("intent (deterministic)", () => {
  it("one barcode → lookup", () => expect(parseIntent("8909106018327")).toEqual({ k: "lookup", barcode: "8909106018327" }));
  it("spoken digits with spaces", () => expect(parseIntent("8 9 0 9 1 0 6 0 1 8 3 2 7")).toEqual({ k: "lookup", barcode: "8909106018327" }));
  it("Kannada digits", () => expect(normaliseTranscript("೮೯೦೯")).toBe("8909"));
  it("barcode + amount → portion", () => expect(parseIntent("8909106018327 in 30 g")).toEqual({ k: "portion", barcode: "8909106018327", grams: "30" }));
  it("Kannada grams", () => expect(parseIntent("8909106018327 30 ಗ್ರಾಂ")).toEqual({ k: "portion", barcode: "8909106018327", grams: "30" }));
  it("two barcodes → compare", () => expect(parseIntent("8909106018327 and 7622202818332")).toEqual({ k: "compare", a: "8909106018327", b: "7622202818332" }));
  it("wrong check digit is not a barcode → help", () => expect(parseIntent("8909106018328")).toEqual({ k: "help" }));
  it("anything else → help", () => expect(parseIntent("hello")).toEqual({ k: "help" }));
});
