import { describe, expect, it } from "vitest";
import found from "@/lib/__fixtures__/off-v3.6-product-found.json";
import { createBarcodeLookup } from "@/lib/off/lookup";
import type { OffDeps } from "@/lib/off/client";
import { createWaLookup } from "@/whatsapp/lookup";
import { discoverByBarcode, type SourceAdapter } from "./productDiscovery";
import { shapeDiscovery } from "./response";
import { createOffAdapter } from "./sources/off";
import type { SourceHit } from "./sources/types";
import { createCatalogueAdapter } from "./sources/catalogue";

const cfg = () => ({ baseUrl: "https://world.openfoodfacts.net", contactEmail: "team@example.org", appVersion: "0.1.0" });
function off(body: unknown, status = 200): SourceAdapter<SourceHit> {
  const deps: OffDeps = { fetch: (async () => new Response(JSON.stringify(body), { status })) as unknown as typeof fetch, sleep: async () => {}, now: () => new Date("2026-12-06T10:00:00Z"), allow: async () => true, random: () => 0 };
  return createOffAdapter(createBarcodeLookup(cfg, deps, { get: async () => undefined, set: async () => {} }));
}
const cat = (rows: unknown[] | null, error: unknown = null) => createCatalogueAdapter(() => ({ from: () => ({ select: () => ({ eq: async () => ({ data: rows, error }) }) }) }));
const CODE = "8901063139374";
const run = (adapters: SourceAdapter<SourceHit>[]) => discoverByBarcode(CODE, adapters, { evidence: { expectedMarket: "INDIA" } });

describe("API response shaping", () => {
  it("exact OFF match → 200 identified, candidate + record, no raw payload keys", async () => {
    const { status, body } = shapeDiscovery(await run([cat([]), off(found.body)]));
    const b = body as { status: string; identity: { verdict: string; needsConfirmation: boolean; providers: unknown[] }; entries: { candidate: { brand: string }; nutrition: string; record: { k: string } }[] };
    expect(status).toBe(200);
    expect(b.status).toBe("identified");
    expect(b.identity).toMatchObject({ verdict: "exact", needsConfirmation: false });
    expect(b.entries[0]).toMatchObject({ nutrition: "available", candidate: { brand: "Britannia" }, record: { k: "off" } });
    expect(JSON.stringify(body)).not.toContain("input_sets"); // the provider's own structure never reaches the client
  });
  it("unreadable nutrition: still 200 identified, nutrition 'unreadable', record null (never a 404/422)", async () => {
    const b2 = structuredClone(found.body) as { product: { schema_version: number } };
    b2.product.schema_version = 999;
    const { status, body } = shapeDiscovery(await run([off(b2)]));
    expect(status).toBe(200);
    expect((body as { entries: { nutrition: string; record: unknown }[] }).entries[0]).toMatchObject({ nutrition: "unreadable", record: null });
  });
  it("no match anywhere → 404 with provider outcomes; one provider down + no match → 503, not 404", async () => {
    expect(shapeDiscovery(await run([cat([]), off({}, 404)])).status).toBe(404);
    const r = shapeDiscovery(await run([cat([]), off({}, 503)]));
    expect(r.status).toBe(503);
    expect((r.body as { discovery: { providers: { status: string }[] } }).discovery.providers.map((p) => p.status)).toEqual(["no_match", "unavailable"]);
    expect(shapeDiscovery(await run([off({}, 429)])).status).toBe(429);
  });
  it("different market → needs confirmation", async () => {
    const b2 = structuredClone(found.body) as { product: { countries_tags: string[] } };
    b2.product.countries_tags = ["en:france"];
    const { body } = shapeDiscovery(await run([off(b2)]));
    expect((body as { identity: { verdict: string; needsConfirmation: boolean } }).identity).toMatchObject({ verdict: "different_market", needsConfirmation: true });
  });
  it("bad barcode → 400", async () => {
    expect(shapeDiscovery(await discoverByBarcode("8901063139375", [off(found.body)])).status).toBe(400);
  });
});

describe("WhatsApp on the shared pipeline", () => {
  const wa = (adapters: SourceAdapter<SourceHit>[]) => createWaLookup((c) => discoverByBarcode(c, adapters, { evidence: { expectedMarket: "INDIA" } }));
  it("exact → the product is read out", async () => {
    const r = await wa([off(found.body)])(CODE);
    expect(r).toMatchObject({ brand: "Britannia", source: "open_food_facts" });
  });
  it("a different-market record is 'unsure', not read out", async () => {
    const b2 = structuredClone(found.body) as { product: { countries_tags: string[] } };
    b2.product.countries_tags = ["en:france"];
    expect(await wa([off(b2)])(CODE)).toBe("unsure");
  });
  it("unreadable nutrition is 'unsure' (identified but nothing to read), never 'not_found'", async () => {
    const b2 = structuredClone(found.body) as { product: { schema_version: number } };
    b2.product.schema_version = 999;
    expect(await wa([off(b2)])(CODE)).toBe("unsure");
  });
  it("no match → not_found; provider down → unavailable", async () => {
    expect(await wa([cat([]), off({}, 404)])(CODE)).toBe("not_found");
    expect(await wa([cat([]), off({}, 503)])(CODE)).toBe("unavailable");
  });
});
