import { describe, expect, it } from "vitest";
import boost from "@/lib/__fixtures__/off-v3.6-product-boost.json";
import { createBarcodeLookup } from "@/lib/off/lookup";
import type { OffDeps } from "@/lib/off/client";
import { asProduct, barcodeView, entryToCurrent } from "@/lib/productView";
import { IdentityHandoffZ } from "@/contracts/candidate";
import { buildHandoff, buildManualHandoff } from "./handoff";
import { discoverByBarcode } from "./productDiscovery";
import { shapeDiscovery, type EntryView, type IdentityBlock } from "./response";
import { createOffAdapter } from "./sources/off";

const cfg = () => ({ baseUrl: "https://world.openfoodfacts.net", contactEmail: "team@example.org", appVersion: "0.1.0" });
const CODE = "8909106018327";
async function api(body: unknown, expectedMarket: "INDIA" | null = "INDIA") {
  const deps: OffDeps = { fetch: (async () => new Response(JSON.stringify(body), { status: 200 })) as unknown as typeof fetch, sleep: async () => {}, now: () => new Date("2026-12-06T10:00:00Z"), allow: async () => true, random: () => 0 };
  const off = createOffAdapter(createBarcodeLookup(cfg, deps, { get: async () => undefined, set: async () => {} }));
  const { status, body: b } = shapeDiscovery(await discoverByBarcode(CODE, [off], { evidence: { expectedMarket } }));
  return barcodeView(status, JSON.parse(JSON.stringify(b))); // through JSON, exactly as the client receives it
}

describe("client view of an identified response", () => {
  it("exact + readable nutrition → asProduct opens it straight away, with the OFF match kept", async () => {
    const v = await api((boost as { body: unknown }).body);
    expect(v.k).toBe("identified");
    const p = asProduct(v);
    expect(p?.current.product.barcode).toBe(CODE);
    expect(p?.current.match?.status).toBe("EXACT_MATCH");
  });
  it("a record needing confirmation is NOT opened by asProduct (retail / reopen never guess)", async () => {
    const b = structuredClone((boost as { body: unknown }).body) as { product: { countries_tags: string[] } };
    b.product.countries_tags = ["en:france"];
    const v = await api(b);
    expect(v.k === "identified" && v.identity.verdict).toBe("different_market");
    expect(asProduct(v)).toBeNull();
  });
  it("after the user confirms, the opened product says LIKELY (confirmed by user), never exact", async () => {
    const b = structuredClone((boost as { body: unknown }).body) as { product: { countries_tags: string[] } };
    b.product.countries_tags = ["en:france"];
    const v = await api(b);
    if (v.k !== "identified") throw new Error(v.k);
    const c = entryToCurrent(v.entries[0], { confirmedByUser: true });
    expect(c?.current.match).toMatchObject({ status: "LIKELY_MATCH" });
    expect(c?.current.match?.reasons).toContain("confirmed_by_user");
  });
  it("unreadable nutrition → identified, no Quick View record", async () => {
    const b = structuredClone((boost as { body: unknown }).body) as { product: { schema_version: number } };
    b.product.schema_version = 999;
    const v = await api(b);
    if (v.k !== "identified") throw new Error(v.k);
    expect(v.entries[0]).toMatchObject({ nutrition: "unreadable", record: null });
    expect(asProduct(v)).toBeNull();
  });
  it("a malformed candidate in the response is an error, never shown", () => {
    const v = barcodeView(200, { status: "identified", identity: { verdict: "exact", groups: [{ lead: 0, members: [0] }] }, entries: [{ candidate: { source: "nope" } }] });
    expect(v.k).toBe("error");
  });
  it("legacy responses (older stubs) still parse", () => {
    expect(barcodeView(404, { error: { code: "not_found" } }).k).toBe("not_found");
  });
});

describe("identity handoff (Phase 3)", () => {
  async function identified() {
    const v = await api((boost as { body: unknown }).body);
    if (v.k !== "identified") throw new Error(v.k);
    return v as { identity: IdentityBlock; entries: EntryView[] };
  }
  it("auto: exact barcode match → self-contained snapshot with both barcode forms, source and providers", async () => {
    const { identity, entries } = await identified();
    const h = buildHandoff({ identity, entry: entries[0], confirmedBy: "auto", at: "2026-12-06T10:00:00.000Z" })!;
    expect(IdentityHandoffZ.safeParse(h).success).toBe(true);
    expect(h).toMatchObject({ verdict: "exact", confirmedBy: "auto", scannedBarcode: CODE, canonicalBarcode: "0" + CODE, nutrition: "available" });
    expect(h.candidate).toMatchObject({ source: "open_food_facts", sourceId: CODE, retrievedAt: "2026-12-06T10:00:00.000Z" });
    expect(h.providers).toEqual([{ source: "open_food_facts", status: "match" }]);
  });
  it("is a snapshot: changing the source array afterwards does not change it", async () => {
    const { identity, entries } = await identified();
    const h = buildHandoff({ identity, entry: entries[0], confirmedBy: "user" })!;
    const before = JSON.stringify(h);
    entries[0].candidate.brand = "Changed";
    expect(JSON.stringify(JSON.parse(before))).toBe(before);
    expect(h.candidate?.brand).not.toBe("Changed");
  });
  it("manual: the user's own words, no candidate, never a source match", () => {
    const h = buildManualHandoff({ scannedBarcode: CODE, manual: { brand: "Horlicks", name: "Boost", variant: null, packText: "500 g" } })!;
    expect(h).toMatchObject({ confirmedBy: "manual", candidate: null, verdict: "insufficient", reasons: ["entered_by_user"] });
    expect(h.manual?.name).toBe("Boost");
  });
  it("a manual identity needs a name", () => {
    expect(buildManualHandoff({ scannedBarcode: null, manual: { brand: null, name: "", variant: null, packText: null } })).toBeNull();
  });
});
