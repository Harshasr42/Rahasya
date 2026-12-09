// Every branch of the Trust Engine with injected sources (no network). Discovery itself is the real orchestrator.
import { describe, expect, it, vi } from "vitest";
import { rec } from "@/nutrition/testkit";
import { discoverByBarcode, type AdapterResult, type SourceAdapter } from "@/products/productDiscovery";
import { catalogueCandidate } from "@/products/sources/catalogue";
import { offCandidate } from "@/products/sources/off";
import type { SourceHit } from "@/products/sources/types";
import type { TextSearchResult } from "@/lib/off/textSearch";
import { mapSearchHit } from "@/lib/off/textSearch";
import type { CatalogueProduct } from "@/types/catalogue";
import type { NutrientRecord } from "@/types/nutrition";
import { verifyProduct, type TrustDeps } from "./engine";
import { TrustRequestZ } from "./request";
import type { TrustRequest } from "./types";

const CODE = "8901063139374";
const NOW = new Date("2026-12-09T00:00:00.000Z");

const n = (id: NutrientRecord["nutrientId"], value: string | null, over: Partial<NutrientRecord> = {}) =>
  rec({ nutrientId: id, declaredValue: value, declaredUnit: value === null ? null : id === "sodium" ? "mg" : id === "energy" ? "kcal" : "g", basis: "per_100g", unavailableReason: value === null ? "not_declared" : null, ...over });
const offN = (id: NutrientRecord["nutrientId"], value: string | null) => n(id, value, { source: "open_food_facts", extractionState: "external_record", evidenceStatus: "external_community" });

const product = (over: Partial<CatalogueProduct> = {}): CatalogueProduct => ({
  id: "c0000000-0000-4000-8000-000000000001",
  name: "Bourbon",
  brand: "Britannia",
  variant: "Original",
  netQty: "60",
  netUnit: "g",
  barcode: CODE,
  category: "biscuits",
  servingQty: null,
  servingUnit: null,
  ingredients: "wheat flour, sugar",
  allergensDeclared: "wheat",
  fssaiLicence: null,
  evidenceStatus: "double_transcribed",
  lastVerifiedAt: "2026-11-01",
  recallStatus: "not_checked_by_app",
  nutrients: [n("total_sugars", "38", { source: "catalogue_double_transcription" }), n("sodium", "300", { source: "catalogue_double_transcription" })],
  isSample: false,
  ...over,
});

interface OffSpec {
  brand?: string;
  name?: string;
  quantity?: string | null;
  nutrients?: NutrientRecord[];
  modified?: string;
  code?: string;
}
function offPayload(s: OffSpec = {}): AdapterResult<SourceHit> {
  const code = s.code ?? CODE;
  const nutrients = s.nutrients ?? [offN("total_sugars", "38"), offN("sodium", "300")];
  const off = {
    kind: "ok" as const,
    cached: false,
    data: {
      product: { name: s.name ?? "Bourbon", brand: s.brand ?? "Britannia", variant: s.quantity === undefined ? "60 g" : s.quantity, netQty: "60", netUnit: "g" as const, servingQty: null, servingUnit: null, piecesPerServing: null, fssaiLicence: null, barcode: code, sourceRef: `https://world.openfoodfacts.org/product/${code}`, retrievedAt: "2026-12-09T00:00:00.000Z", sourceLastModified: s.modified ?? "2026-11-20T00:00:00.000Z", categoryTags: ["en:biscuits"] },
      nutrients,
      missingEssentials: [],
      countriesTags: ["en:india"],
      ingredients: null,
      allergenTags: [],
      tracesTags: [],
    },
  };
  const c = offCandidate(off as never)!;
  return { kind: "found", payload: { candidates: [c], nutrition: nutrients.length ? "available" : "none", detail: { k: "off", off: off as never } }, sourceRef: c.sourceUrl, retrievedAt: c.retrievedAt, cached: false };
}
const catPayload = (...ps: CatalogueProduct[]): AdapterResult<SourceHit> => ({
  kind: "found",
  payload: { candidates: ps.map((p) => catalogueCandidate(p)!), nutrition: "available", detail: { k: "catalogue", products: ps } },
  sourceRef: null,
  retrievedAt: null,
  cached: false,
});

interface World {
  catalogue?: AdapterResult<SourceHit> | "throw" | "hang";
  off?: AdapterResult<SourceHit> | "throw" | "hang";
  byName?: Awaited<ReturnType<TrustDeps["searchCatalogue"]>>;
  text?: TextSearchResult;
}
function deps(w: World = {}) {
  const adapter = (id: "rahasya_catalogue" | "open_food_facts", r: World["catalogue"]): SourceAdapter<SourceHit> => ({
    id,
    priority: id === "rahasya_catalogue" ? 0 : 1,
    accepts: "gtin",
    lookup: async () => {
      if (r === "throw") throw new Error("down");
      if (r === "hang") return new Promise<never>(() => {});
      return r ?? { kind: "not_found" };
    },
  });
  const searchText = vi.fn(async (): Promise<TextSearchResult> => w.text ?? { kind: "ok", candidates: [], retrievedAt: NOW.toISOString(), cached: false });
  const searchCatalogue = vi.fn(async () => w.byName ?? { kind: "ok" as const, products: [] });
  const d: TrustDeps = {
    discover: (code, opts) => discoverByBarcode(code, [adapter("rahasya_catalogue", w.catalogue), adapter("open_food_facts", w.off)], { ...opts, timeoutMs: 20 }),
    searchCatalogue,
    searchText,
    now: () => NOW,
  };
  return { d, searchText, searchCatalogue };
}

const request = (over: Partial<TrustRequest> = {}, current: Partial<TrustRequest["current"]> = {}): TrustRequest => ({
  barcode: CODE,
  name: "Bourbon",
  brand: "Britannia",
  variant: null,
  packText: null,
  current: { nutrients: [], ingredients: null, allergenTags: [], retrievedAt: null, lastModified: null, labelConfirmed: false, ...current },
  confirmed: null,
  ...over,
});
const field = (r: Awaited<ReturnType<typeof verifyProduct>>, id: string) => r.fields.find((f) => f.field === id)!;
const statusOf = (r: Awaited<ReturnType<typeof verifyProduct>>, id: string) => r.sources.find((s) => s.id === id)!.status;
const hit = (code: string, name: string, brand = "Britannia", quantity = "60 g") => mapSearchHit({ code, product_name: name, brands: brand, quantity }, NOW.toISOString())!;
const textOk = (...c: ReturnType<typeof hit>[]): TextSearchResult => ({ kind: "ok", candidates: c, retrievedAt: NOW.toISOString(), cached: false });

describe("exact barcode", () => {
  it("compares catalogue and OFF, keeps both values, claims no official source", async () => {
    const r = await verifyProduct(request(), deps({ catalogue: catPayload(product()), off: offPayload(), byName: { kind: "ok", products: [product()] } }).d);
    expect(r.identity.state).toBe("exact_barcode");
    expect(r.used.map((u) => [u.type, u.match])).toEqual([["catalogue", "exact_barcode"], ["off", "exact_barcode"]]);
    expect(field(r, "total_sugars")).toMatchObject({ state: "agrees" });
    expect(field(r, "total_sugars").values.map((v) => v.value)).toEqual(["38", "38"]);
    expect(r.official).toBe("none_supported");
    expect(JSON.stringify(r)).not.toMatch(/confidence|score/i);
    expect(statusOf(r, "store_master")).toBe("not_configured");
    expect(statusOf(r, "off_search")).toBe("not_searched");
  });
  it("a large difference is a conflict; a small one needs a look; nothing is overwritten", async () => {
    const off = offPayload({ nutrients: [offN("total_sugars", "21"), offN("sodium", "330")] });
    const r = await verifyProduct(request(), deps({ catalogue: catPayload(product()), off }).d);
    expect(field(r, "total_sugars")).toMatchObject({ state: "conflicts", reason: "large_difference" });
    expect(field(r, "total_sugars").values.map((v) => v.value)).toEqual(["38", "21"]);
    expect(field(r, "sodium")).toMatchObject({ state: "needs_verification", reason: "small_difference" });
  });
  it("zero stays zero and missing stays missing", async () => {
    const off = offPayload({ nutrients: [offN("trans_fat", "0"), offN("protein", null)] });
    const r = await verifyProduct(request(), deps({ off }).d);
    expect(field(r, "trans_fat")).toMatchObject({ state: "single_source" });
    expect(field(r, "trans_fat").values[0].value).toBe("0");
    expect(field(r, "protein")).toMatchObject({ state: "missing" });
    expect(field(r, "protein").values[0].value).toBeNull();
    expect(field(r, "allergens").state).toBe("missing");
  });
  it("an old record is possibly outdated", async () => {
    const r = await verifyProduct(request(), deps({ off: offPayload({ modified: "2025-01-01T00:00:00.000Z" }) }).d);
    expect(field(r, "total_sugars")).toMatchObject({ state: "possibly_outdated" });
  });
  it("the user's unchecked packet read needs verification; a correction keeps what was read", async () => {
    const mine = [n("total_sugars", "38", { extractionState: "awaiting_confirmation" }), n("sodium", "300", { source: "user_correction", extractionState: "corrected_by_user", originalExtracted: { declaredValue: "800", declaredUnit: "mg", basis: "per_100g" } })];
    const r = await verifyProduct(request({}, { nutrients: mine }), deps({ off: offPayload() }).d);
    expect(r.used.map((u) => u.type)).toEqual(["packet", "correction", "off"]);
    expect(field(r, "total_sugars").state).toBe("needs_verification");
    expect(field(r, "sodium").state).toBe("agrees");
    expect(field(r, "sodium").values.find((v) => v.sourceKey === "yours:correction")!.original!.value).toBe("800");
  });
});

describe("source failures are isolated", () => {
  it("OFF down: catalogue still compared; OFF is 'unavailable', never 'no match'", async () => {
    const r = await verifyProduct(request(), deps({ catalogue: catPayload(product()), off: "throw" }).d);
    expect(r.identity.state).toBe("exact_barcode");
    expect(statusOf(r, "open_food_facts")).toBe("unavailable");
  });
  it("timeout is unavailable; rate limit is reported as such", async () => {
    expect(statusOf(await verifyProduct(request(), deps({ off: "hang" }).d), "open_food_facts")).toBe("unavailable");
    expect(statusOf(await verifyProduct(request(), deps({ off: { kind: "rate_limited" } }).d), "open_food_facts")).toBe("rate_limited");
  });
  it("both barcode sources and both searches failing never reads as 'not found'", async () => {
    const w = deps({ catalogue: "throw", off: "throw", byName: { kind: "unavailable" }, text: { kind: "unavailable" } as TextSearchResult });
    const r = await verifyProduct(request(), w.d);
    expect(r.identity.state).toBe("unidentified");
    expect(r.sources.filter((s) => s.status === "no_match")).toEqual([]);
  });
  it("a failed name search does not hide a barcode match", async () => {
    const r = await verifyProduct(request(), deps({ catalogue: catPayload(product()), byName: { kind: "unavailable" } }).d);
    expect(statusOf(r, "rahasya_catalogue")).toBe("matched");
  });
  it("the user's database copy is shown when that source does not answer now", async () => {
    const r = await verifyProduct(request({}, { nutrients: [offN("total_sugars", "38")] }), deps({ off: "throw" }).d);
    expect(r.used).toMatchObject([{ key: "yours:off", type: "off", match: "user_confirmed" }]);
  });
});

describe("candidates are never used without confirmation", () => {
  it("no barcode: nothing is exact; catalogue and text hits are offered", async () => {
    const w = deps({ byName: { kind: "ok", products: [product({ barcode: null })] }, text: textOk(hit("8901063139381", "Bourbon")) });
    const r = await verifyProduct(request({ barcode: null }), w.d);
    expect(r.identity.state).toBe("needs_confirmation");
    expect(r.offers.map((o) => o.candidate.source)).toEqual(["rahasya_catalogue", "off_search"]);
    expect(r.used).toEqual([]);
    expect(r.fields.filter((f) => f.state !== "missing")).toEqual([]);
  });
  it("OFF text search runs only when OFF gave no usable record by barcode", async () => {
    const ok = deps({ off: offPayload() });
    await verifyProduct(request(), ok.d);
    expect(ok.searchText).not.toHaveBeenCalled();
    const none = deps();
    await verifyProduct(request(), none.d);
    expect(none.searchText).toHaveBeenCalledOnce();
    const noName = deps();
    await verifyProduct(request({ name: null, brand: null }), noName.d);
    expect(noName.searchText).not.toHaveBeenCalled();
    expect(noName.searchCatalogue).not.toHaveBeenCalled();
  });
  it("another variant, pack or barcode is listed as not used with the reason", async () => {
    const w = deps({
      byName: { kind: "ok", products: [product({ barcode: null, variant: "Orange" }), product({ id: "c0000000-0000-4000-8000-000000000002", barcode: null, netQty: "120" })] },
      text: textOk(hit("8901063139381", "Bourbon")),
    });
    const r = await verifyProduct(request({ variant: "Original", packText: "60 g" }), w.d);
    expect(r.offers).toEqual([]);
    expect(r.notUsed.flatMap((x) => x.reasons)).toEqual(expect.arrayContaining(["different_variant", "different_pack", "different_barcode"]));
  });
  it("duplicates with one GTIN are offered once", async () => {
    const r = await verifyProduct(request({ barcode: null }), deps({ byName: { kind: "ok", products: [product()] }, text: textOk(hit(CODE, "Bourbon")) }).d);
    expect(r.offers).toHaveLength(1);
  });
  it("sources that disagree about the product are offered, then the confirmed one is used as user-confirmed", async () => {
    const world = { catalogue: catPayload(product()), off: offPayload({ brand: "Sunfeast", name: "Dream Cream" }) };
    const first = await verifyProduct(request({ name: null, brand: null }), deps(world).d);
    expect(first.identity.state).toBe("needs_confirmation");
    expect(first.used).toEqual([]);
    expect(first.offers).toHaveLength(2);
    const pick = first.offers[0].candidate;
    const second = await verifyProduct(request({ name: null, brand: null, confirmed: { source: "rahasya_catalogue", sourceId: pick.sourceId, barcode: pick.barcode } }), deps(world).d);
    expect(second.identity.state).toBe("user_confirmed");
    expect(second.used).toMatchObject([{ type: "catalogue", match: "user_confirmed" }]);
    expect(second.notUsed.map((x) => x.candidate.source)).toContain("open_food_facts");
  });
  it("confirming a text hit fetches the full record by its code and is not barcode verification", async () => {
    const r = await verifyProduct(request({ barcode: null, name: "Bourbon biscuit", confirmed: { source: "off_search", sourceId: CODE, barcode: CODE } }), deps({ off: offPayload() }).d);
    expect(r.identity.state).toBe("user_confirmed");
    expect(r.used).toMatchObject([{ type: "off", match: "user_confirmed" }]);
    expect(r.insufficientData).toBe(false);
  });
  it("a confirmed record that cannot be fetched, is thin, or is another brand → insufficient data", async () => {
    const confirmed = { source: "off_search" as const, sourceId: CODE, barcode: CODE };
    for (const off of ["throw" as const, offPayload({ nutrients: [] }), offPayload({ brand: "Sunfeast" })]) {
      const r = await verifyProduct(request({ barcode: null, confirmed }), deps({ off }).d);
      expect(r.insufficientData).toBe(true);
      expect(r.used).toEqual([]);
    }
  });
  it("a confirmed catalogue entry without a barcode is used as user-confirmed", async () => {
    const p = product({ barcode: null });
    const r = await verifyProduct(request({ barcode: null, confirmed: { source: "rahasya_catalogue", sourceId: p.id, barcode: null } }), deps({ byName: { kind: "ok", products: [p] } }).d);
    expect(r.identity.state).toBe("user_confirmed");
    expect(r.used).toMatchObject([{ type: "catalogue", match: "user_confirmed" }]);
  });
});

describe("manual recovery without a barcode match", () => {
  it("is comparable as user-confirmed and never labelled exact barcode", async () => {
    const mine = [n("total_sugars", "20")];
    for (const barcode of [null, CODE]) {
      const r = await verifyProduct(request({ barcode }, { nutrients: mine, labelConfirmed: true }), deps().d);
      expect(r.identity.state).toBe("user_confirmed");
      expect(r.used).toMatchObject([{ type: "packet", match: "your_packet" }]);
      expect(r.used.some((u) => u.match === "exact_barcode")).toBe(false);
      expect(field(r, "total_sugars").state).toBe("single_source");
    }
  });
});

describe("request validation", () => {
  it("accepts the screen's shape and refuses oversize or unknown values", () => {
    const body = request({}, { nutrients: [n("sodium", "1")] });
    expect(TrustRequestZ.safeParse(body).success).toBe(true);
    expect(TrustRequestZ.safeParse({ ...body, barcode: "abc" }).success).toBe(false);
    expect(TrustRequestZ.safeParse({ ...body, current: { ...body.current, nutrients: Array(41).fill(body.current.nutrients[0]) } }).success).toBe(false);
  });
});
