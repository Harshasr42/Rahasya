// Phase 2 stubs: the REAL discovery pipeline (adapters → classifier → response shaping) run over RECORDED provider
// responses, so the browser sees exactly what the live route would send. Nothing here is invented identity data.
import type { Page, Route } from "@playwright/test";
import boost from "../../src/lib/__fixtures__/off-v3.6-product-boost.json";
import parle from "../../src/lib/__fixtures__/sal-search-parle-g.json";
import type { OffDeps } from "../../src/lib/off/client";
import { createBarcodeLookup } from "../../src/lib/off/lookup";
import { mapSearchHit } from "../../src/lib/off/textSearch";
import { discoverByBarcode, type SourceAdapter } from "../../src/products/productDiscovery";
import { resolveProduct, type ResolveDeps } from "../../src/lib/nutrition-resolver/orchestrator";
import { resolvedView } from "../../src/lib/nutrition-resolver/view";
import { shapeDiscovery } from "../../src/products/response";
import { createCatalogueAdapter } from "../../src/products/sources/catalogue";
import { createOffAdapter } from "../../src/products/sources/off";
import type { SourceHit } from "../../src/products/sources/types";

export const BOOST = "8909106018327";
const cfg = () => ({ baseUrl: "https://world.openfoodfacts.net", contactEmail: "team@example.org", appVersion: "0.1.0" });
type Tweak = (b: { product: Record<string, unknown> }) => void;

export function offFrom(tweak?: Tweak, status = 200): SourceAdapter<SourceHit> {
  const body = structuredClone((boost as { body: unknown }).body) as { product: Record<string, unknown> };
  tweak?.(body);
  const deps: OffDeps = { fetch: (async () => new Response(JSON.stringify(body), { status })) as unknown as typeof fetch, sleep: async () => {}, now: () => new Date("2026-12-06T10:00:00Z"), allow: async () => true, random: () => 0 };
  return createOffAdapter(createBarcodeLookup(cfg, deps, { get: async () => undefined, set: async () => {} }));
}
export function catalogueRows(rows: unknown[]): SourceAdapter<SourceHit> {
  return createCatalogueAdapter(() => ({ from: () => ({ select: () => ({ eq: async () => ({ data: rows, error: null }) }) }) }));
}
export const row = (o: Record<string, unknown> = {}) => ({
  id: "6d1f8f4e-0000-4000-8000-000000000001", name: "Boost", brand: "Sunfeast", variant: "Malt", net_qty: "500", net_unit: "g", barcode: BOOST, category: "health drink",
  serving_qty: null, serving_unit: null, pieces_per_serving: null, ingredients: "x", allergens_declared: null, fssai_licence: null, evidence_status: "double_transcribed",
  last_verified_at: "2026-11-01", recall_status: "not_checked_by_app", conflicts: null, catalogue_nutrients: [], ...o,
});

/** Answer the resolver and /api/products/barcode/:code with the shaped result of the given adapters (live pipeline, recorded data). */
export async function stubDiscovery(page: Page, adapters: SourceAdapter<SourceHit>[], onCall?: (code: string) => void, more: Partial<ResolveDeps> = {}) {
  await page.route("**/api/products/resolve", async (route: Route) => {
    const { barcode, web } = route.request().postDataJSON() as { barcode: string; web?: boolean };
    onCall?.(barcode);
    const r = await resolveProduct({ barcode, web }, { discover: (c, o) => discoverByBarcode(c, adapters, { ...o, evidence: { expectedMarket: "INDIA" } }), findPacks: async () => [], web: { state: async () => "off", run: async () => ({ kind: "nothing" }) }, ...more });
    return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(resolvedView(r)) });
  });
  await page.route("**/api/products/barcode/**", async (route: Route) => {
    const code = route.request().url().split("/").pop()!.split("?")[0];
    onCall?.(code);
    const { status, body } = shapeDiscovery(await discoverByBarcode(code, adapters, { evidence: { expectedMarket: "INDIA" } }));
    return route.fulfill({ status, contentType: "application/json", body: JSON.stringify(body) });
  });
}

export async function stubCatalogueSearch(page: Page, reply: (q: string) => unknown) {
  await page.route("**/api/products/search?**", (r) => r.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(reply(new URL(r.request().url()).searchParams.get("q") ?? "")) }));
}

/** The recorded Search-a-licious answer, shaped by the real mapper, through the external route's contract. */
export async function stubExternal(page: Page, mode: "ok" | "503" | "empty" = "ok") {
  const candidates = ((parle.body as { hits: unknown[] }).hits).map((h) => mapSearchHit(h, "2026-12-06T10:00:00.000Z")).filter(Boolean).slice(0, 4);
  await page.route("**/api/products/search/external**", (r) => {
    if (mode === "503") return r.fulfill({ status: 503, contentType: "application/json", body: JSON.stringify({ error: { code: "service_unavailable" } }) });
    return r.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ status: "ok", candidates: mode === "empty" ? [] : candidates, cached: false }) });
  });
  return candidates as { barcode: string; name: string }[];
}

export const appState = (page: Page) => page.evaluate(() => JSON.parse(sessionStorage.getItem("rahasya.state.v1") ?? "{}") as Record<string, any>); // eslint-disable-line @typescript-eslint/no-explicit-any
