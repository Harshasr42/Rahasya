import { describe, expect, it, vi } from "vitest";
import found from "@/lib/__fixtures__/off-v3.6-product-found.json";
import noNutrition from "@/lib/__fixtures__/off-v3.6-product-no-nutrition.json";
import maggi from "@/lib/__fixtures__/off-v3.6-product-maggi-qty-no-unit.json";
import lays from "@/lib/__fixtures__/off-v3.6-product-lays.json";
import { createBarcodeLookup } from "@/lib/off/lookup";
import type { OffDeps } from "@/lib/off/client";
import { createBreaker } from "../breaker";
import { createCatalogueAdapter, type CatalogueDb } from "./catalogue";
import { createOffAdapter } from "./off";

const cfg = () => ({ baseUrl: "https://world.openfoodfacts.net", contactEmail: "team@example.org", appVersion: "0.1.0" });
const sig = new AbortController().signal;
function offLookup(body: unknown, status = 200) {
  const store = new Map<string, never>();
  const deps: OffDeps = { fetch: (async () => new Response(JSON.stringify(body), { status })) as unknown as typeof fetch, sleep: async () => {}, now: () => new Date("2026-12-06T10:00:00Z"), allow: async () => true, random: () => 0 };
  return createBarcodeLookup(cfg, deps, { get: async (k) => store.get(k), set: async (k, v) => void store.set(k, v as never) });
}
const offOf = (body: unknown, code: string, status = 200) => createOffAdapter(offLookup(body, status)).lookup(code, sig);

describe("OFF adapter → candidates (real recorded responses)", () => {
  it("Britannia Bourbon: identity with pack separate from variant, never any nutrient", async () => {
    const r = await offOf(found.body, "8901063139374");
    if (r.kind !== "found") throw new Error(r.kind);
    const c = r.payload.candidates[0];
    expect(c).toMatchObject({ source: "open_food_facts", sourceId: "8901063139374", brand: "Britannia", name: "BOURBON", variant: null, packQty: "60", packUnit: "g", packText: "60g", market: "INDIA", evidence: "community" });
    expect(Object.keys(c)).not.toContain("nutrients");
    expect(r.payload.nutrition).toBe("available");
    expect(r.retrievedAt).toBe("2026-12-06T10:00:00.000Z");
  });
  it("pack text with no unit ('70') stays text; no quantity is invented", async () => {
    const r = await offOf(maggi.body, "8901058000290");
    if (r.kind !== "found") throw new Error(r.kind);
    expect(r.payload.candidates[0]).toMatchObject({ packText: "70", packQty: null, packUnit: null, variant: null, brand: "Nestlé" });
    expect(r.payload.candidates[0].imageUrl).toMatch(/^https:\/\/images\.openfoodfacts\.net\//);
  });
  it("Lay's: pack parsed from the record, brand apostrophe kept", async () => {
    const r = await offOf(lays.body, "8901491101837");
    if (r.kind !== "found") throw new Error(r.kind);
    expect(r.payload.candidates[0]).toMatchObject({ brand: "Lay's", packQty: "50", packUnit: "g" });
  });
  it("a record with NO nutrition is still an identified product (nutrition status 'none')", async () => {
    const r = await offOf(noNutrition.body, noNutrition.body.product.code);
    if (r.kind !== "found") throw new Error(r.kind);
    expect(r.payload.nutrition).toBe("none");
    expect(r.payload.candidates).toHaveLength(1);
  });
  it("an unreadable nutrition schema keeps the identity (never not_found) and says 'unreadable'", async () => {
    const b = structuredClone(found.body) as { product: { schema_version: number } };
    b.product.schema_version = 999;
    const r = await offOf(b, "8901063139374");
    if (r.kind !== "found") throw new Error(r.kind);
    expect(r.payload.nutrition).toBe("unreadable");
    expect(r.payload.candidates[0]).toMatchObject({ brand: "Britannia", name: "BOURBON" });
  });
  it("a different code in the answer → not_found for this barcode", async () => {
    const b = structuredClone(found.body) as { product: { code: string } };
    b.product.code = "8901063139381";
    expect((await offOf(b, "8901063139374")).kind).toBe("not_found");
  });
  it("provider failures keep their own meaning", async () => {
    expect((await offOf({}, "8901063139374", 429)).kind).toBe("rate_limited");
    expect((await offOf({}, "8901063139374", 503)).kind).toBe("unavailable");
    expect((await offOf(maggi.body, "8901058000290", 404)).kind).toBe("not_found");
  });
  it("malformed JSON → unavailable, never not_found", async () => {
    const deps: OffDeps = { fetch: (async () => new Response("<html>oops", { status: 200 })) as unknown as typeof fetch, sleep: async () => {}, now: () => new Date(), allow: async () => true, random: () => 0 };
    const l = createBarcodeLookup(cfg, deps, { get: async () => undefined, set: async () => {} });
    expect((await createOffAdapter(l).lookup("8901063139374", sig)).kind).toBe("unavailable");
  });
  it("not configured (no contact email) → not_configured, no request", async () => {
    const fetchMock = vi.fn();
    const deps: OffDeps = { fetch: fetchMock as never, sleep: async () => {}, now: () => new Date(), allow: async () => true, random: () => 0 };
    const l = createBarcodeLookup(() => ({ baseUrl: "https://x.test", contactEmail: "", appVersion: "1" }), deps, { get: async () => undefined, set: async () => {} });
    expect((await createOffAdapter(l).lookup("8901063139374", sig)).kind).toBe("not_configured");
    expect(fetchMock).not.toHaveBeenCalled();
  });
  it("the circuit breaker opens after repeated failures and stops calling OFF", async () => {
    const lookup = vi.fn(async () => ({ kind: "unavailable" }) as const);
    let t = 0;
    const a = createOffAdapter(lookup, createBreaker({ threshold: 3, openMs: 60_000, now: () => t }));
    for (let i = 0; i < 3; i++) expect((await a.lookup("8901063139374", sig)).kind).toBe("unavailable");
    expect(lookup).toHaveBeenCalledTimes(3);
    expect((await a.lookup("8901063139374", sig)).kind).toBe("unavailable");
    expect(lookup).toHaveBeenCalledTimes(3); // short-circuited
    t = 61_000; // half-open: one probe
    await a.lookup("8901063139374", sig);
    expect(lookup).toHaveBeenCalledTimes(4);
  });
});

const row = (o: Record<string, unknown> = {}) => ({
  id: "6d1f8f4e-0000-4000-8000-000000000001", name: "Bourbon", brand: "Britannia", variant: "Original", net_qty: "60", net_unit: "g", barcode: "8901063139374", category: "biscuits",
  serving_qty: null, serving_unit: null, pieces_per_serving: null, ingredients: "x", allergens_declared: null, fssai_licence: null, evidence_status: "double_transcribed",
  last_verified_at: "2026-11-01", recall_status: "not_checked_by_app", conflicts: null, catalogue_nutrients: [], ...o,
});
const db = (res: { data: unknown[] | null; error: unknown }): CatalogueDb => ({ from: () => ({ select: () => ({ eq: async () => res }) }) });

describe("catalogue adapter", () => {
  it("found → curated candidate; variant is the catalogue's own, pack separate", async () => {
    const r = await createCatalogueAdapter(() => db({ data: [row()], error: null })).lookup("8901063139374", sig);
    if (r.kind !== "found") throw new Error(r.kind);
    expect(r.payload.candidates[0]).toMatchObject({ source: "rahasya_catalogue", evidence: "curated", variant: "Original", packQty: "60", packUnit: "g", market: "UNKNOWN", retrievedAt: "2026-11-01T00:00:00.000Z" });
    expect(r.payload.nutrition).toBe("none");
  });
  it("two rows for one barcode → two candidates (never merged)", async () => {
    const r = await createCatalogueAdapter(() => db({ data: [row(), row({ id: "6d1f8f4e-0000-4000-8000-000000000002", variant: "Cream", net_qty: "120" })], error: null })).lookup("8901063139374", sig);
    expect(r.kind === "found" && r.payload.candidates.map((c) => c.packQty)).toEqual(["60", "120"]);
  });
  it("no rows → not_found; db error → unavailable; no db → not_configured", async () => {
    expect((await createCatalogueAdapter(() => db({ data: [], error: null })).lookup("1", sig)).kind).toBe("not_found");
    expect((await createCatalogueAdapter(() => db({ data: null, error: { code: "x" } })).lookup("1", sig)).kind).toBe("unavailable");
    expect((await createCatalogueAdapter(() => null).lookup("1", sig)).kind).toBe("not_configured");
  });
  it("the adapter is read-only: the db surface offers no write", () => {
    const d = db({ data: [], error: null }) as unknown as { from: () => Record<string, unknown> };
    expect(Object.keys(d.from())).toEqual(["select"]);
  });
});
