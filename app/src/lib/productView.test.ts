// Phase 2 view logic: discovery results, variant grouping, Quick View rows, field-level confirmation, reopen refs.
import { describe, expect, it } from "vitest";
import found from "./__fixtures__/off-v3.6-product-found.json";
import {
  barcodeView,
  canOpenResult,
  catalogueToCurrent,
  cleanBarcode,
  essentialRows,
  groupVariants,
  gtinValid,
  pendingRows,
  quickActions,
  quickRows,
  quickSource,
  recentRef,
  searchLocal,
} from "./productView";
import { mapProductV36 } from "./off/mapper";
import { FIXTURES, SAMPLE_BARCODE, SAMPLE_CATALOGUE, sampleBarcodeView } from "@/fixtures";
import { rec } from "@/nutrition/testkit";
import { allergenAlerts } from "@/nutrition/labelIntel";
import en from "@/messages/en.json";
import type { CatalogueProduct } from "@/types/catalogue";

const off = mapProductV36(found.body, "2026-12-05T10:00:00.000Z");
if (off.kind !== "ok") throw new Error("fixture must map");
const offBody = { status: "ok", product: off.data.product, nutrients: off.data.nutrients, missingEssentials: [], countriesTags: off.data.countriesTags };
const msg = (key: string) => key.split(".").reduce<unknown>((o, k) => (o as Record<string, unknown>)?.[k], en) as string;

describe("barcode lookup → view", () => {
  it("OFF result opens Quick View as an off:<code> product", () => {
    const v = barcodeView(200, offBody);
    expect(v).toMatchObject({ k: "product", incomplete: false, current: { scanId: "off:8901063139374" } });
  });
  it("incomplete OFF record still opens, flagged incomplete", () => {
    expect(barcodeView(200, { ...offBody, status: "incomplete" })).toMatchObject({ k: "product", incomplete: true });
  });
  it("one catalogue match opens directly; several variants ask the user to choose", () => {
    const one = barcodeView(200, { status: "catalogue", products: [SAMPLE_CATALOGUE[0]] });
    expect(one.k).toBe("product");
    const two = barcodeView(200, { status: "catalogue", products: SAMPLE_CATALOGUE.slice(0, 2) });
    expect(two.k).toBe("variants");
  });
  it("404 → not found (fallbacks offered by the screen)", () => {
    expect(barcodeView(404, { error: { code: "not_found" } })).toEqual({ k: "not_found", storeInternal: false });
  });
  it("404 for a shop's own code → recovery that says only the shop knows it (S3)", () => {
    expect(barcodeView(404, { error: { code: "not_found" }, discovery: { storeInternal: true } })).toEqual({ k: "not_found", storeInternal: true });
  });
  it("429 and 503 map to different messages; neither is presented as a result", () => {
    const a = barcodeView(429, { error: { code: "rate_limited" } });
    const b = barcodeView(503, { error: { code: "service_unavailable" } });
    expect(a).toMatchObject({ k: "error", message: "lookup.rateLimited", retry: true });
    expect(b).toMatchObject({ k: "error", message: "lookup.serviceUnavailable", retry: true });
    expect(msg("lookup.serviceUnavailable")).not.toMatch(/too many/i);
  });
  it("unknown / malformed responses become a retryable error, never a product", () => {
    expect(barcodeView(200, { status: "weird" }).k).toBe("error");
    expect(barcodeView(500, null).k).toBe("error");
  });
  it("every message key used by the lookup states exists in en.json", () => {
    for (const k of ["lookup.rateLimited", "lookup.serviceUnavailable", "lookup.notConfigured", "lookup.unrecognised", "lookup.incomplete", "barcode.invalid", "lookup.unavailable", "app.offline", "lookup.notFound"])
      expect(typeof msg(k), k).toBe("string");
  });
});

describe("barcode input", () => {
  it("validates GTIN check digits (catches typos before a lookup is spent)", () => {
    expect(gtinValid("8901063139374")).toBe(true); // real Britannia Bourbon barcode from the OFF fixture
    expect(gtinValid("8901063139375")).toBe(false);
    expect(gtinValid("8901063023901")).toBe(true);
    expect(gtinValid("96385074")).toBe(true); // EAN-8
    expect(gtinValid("12345")).toBe(false);
    expect(gtinValid("abcdefghijklm")).toBe(false);
  });
  it("strips spaces and dashes", () => expect(cleanBarcode("8901 0631-39374")).toBe("8901063139374"));
});

describe("sample barcode mode", () => {
  it("replays the captured OFF record only for its own barcode", () => {
    expect(sampleBarcodeView(SAMPLE_BARCODE).k).toBe("product");
    expect(sampleBarcodeView("8901063023901")).toEqual({ k: "not_found" });
  });
});

describe("search: exact variant selection", () => {
  const p = (id: string, variant: string, netQty: string, over: Partial<CatalogueProduct> = {}): CatalogueProduct => ({ ...SAMPLE_CATALOGUE[0], id, variant, netQty, ...over });
  it("groups variants of one product; different products stay separate", () => {
    const g = groupVariants([p("a", "Classic", "150"), p("b", "Classic", "75"), p("c", "Lite", "150"), p("d", "X", "100", { name: "Other" })]);
    expect(g).toHaveLength(2);
    expect(g[0].variants.map((v) => v.id)).toEqual(["b", "a", "c"]);
  });
  it("local sample search matches brand, name or variant (min 2 chars)", () => {
    expect(searchLocal(SAMPLE_CATALOGUE, "a")).toEqual([]);
    expect(searchLocal(SAMPLE_CATALOGUE, SAMPLE_CATALOGUE[0].brand.slice(0, 4)).length).toBeGreaterThan(0);
    expect(searchLocal(SAMPLE_CATALOGUE, "zzzz-no-match")).toEqual([]);
  });
  it("a catalogue product keeps its own values only (no mixing across variants)", () => {
    const c = catalogueToCurrent(SAMPLE_CATALOGUE[0]);
    expect(c.nutrients.every((n) => n.productId === SAMPLE_CATALOGUE[0].id)).toBe(true);
    expect(c.product.dataSource).toBe("catalogue");
  });
});

describe("Quick View rows", () => {
  it("a catalogue record's separate allergen statement reaches every allergy check", () => {
    const p = { ...SAMPLE_CATALOGUE[0], ingredients: "Rice, salt", allergensDeclared: "Contains peanut" };
    const state = (x: typeof p) => allergenAlerts(catalogueToCurrent(x)).find((a) => a.id === "peanut")!.state;
    expect(state(p)).toBe("present");
    expect(state({ ...p, allergensDeclared: "May contain traces of peanut" })).toBe("may_contain");
    expect(state({ ...p, allergensDeclared: null as never })).toBe("not_found");
    expect(state({ ...p, ingredients: null as never })).toBe("insufficient"); // a statement alone never reads as a full list
  });
  it("OFF values calculate for the chosen portion with full provenance (community evidence)", () => {
    const rows = quickRows(off.data.nutrients, { kind: "quantity", value: "30", unit: "g" });
    const sugar = rows.find((r) => r.nutrientId === "total_sugars")!;
    expect(sugar.kind).toBe("calculated");
    expect(sugar.display).toBe("11.1 g");
    expect(sugar.provenance).toMatchObject({ source: "open_food_facts", evidenceStatus: "external_community", formulaId: "F1.100g.qty" });
    expect(sugar.provenance.expression).toBe("37 × 30 ÷ 100");
  });
  it("essentials come first in a fixed order; a missing nutrient shows its reason, not 0", () => {
    const rows = quickRows([rec({ nutrientId: "sodium", declaredValue: null, unavailableReason: "not_declared", basis: "per_100g" }), rec({ nutrientId: "total_sugars", basis: "per_100g", declaredValue: "10" })], { kind: "quantity", value: "50", unit: "g" });
    const e = essentialRows(rows);
    expect(e.map((r) => r.nutrientId)).toEqual(["total_sugars", "sodium"]);
    expect(e[1].kind).toBe("unavailable");
    expect(e[1].display).not.toMatch(/^0/);
  });
  it("unconfirmed photo values never calculate", () => {
    const rows = quickRows([rec({ extractionState: "awaiting_confirmation", basis: "per_100g" })], { kind: "quantity", value: "30", unit: "g" });
    expect(rows[0].kind).not.toBe("calculated");
  });
  it("source label follows the data (photo, OFF, catalogue, sample)", () => {
    expect(quickSource({ scanId: "x", product: off.data.product, nutrients: [] }, false)).toBe("open_food_facts");
    expect(quickSource(catalogueToCurrent(SAMPLE_CATALOGUE[0]), false)).toBe("catalogue");
    expect(quickSource({ scanId: "x", product: { ...off.data.product, dataSource: undefined }, nutrients: [rec()] }, false)).toBe("photo");
    expect(quickSource({ scanId: "x", product: off.data.product, nutrients: [] }, true)).toBe("sample");
  });
  it("OFF products get Compare + on-device Family Lens; no values → neither; never Rahasya Connect for community data", () => {
    expect(quickActions({ scanId: "off:8901063139374", product: off.data.product, nutrients: off.data.nutrients }, false)).toEqual({ family: true, compare: true, concern: false });
    expect(quickActions({ scanId: "off:8901234567890", product: { ...off.data.product, barcode: "8901234567890" }, nutrients: [] }, false)).toEqual({ family: false, compare: false, concern: false });
    expect(quickActions({ scanId: "123e4567-e89b-12d3-a456-426614174000", product: off.data.product, nutrients: [rec()] }, false)).toEqual({ family: true, compare: true, concern: true });
  });
});

describe("field-level confirmation", () => {
  const clear = FIXTURES.clear.status === "ok" ? FIXTURES.clear.nutrients : [];
  it("a fresh extraction cannot open the result until something is confirmed", () => {
    expect(canOpenResult(clear)).toBe(false);
  });
  it("one confirmed value is enough; needs-review rows remain flagged and blocked", () => {
    const rows = [rec({ nutrientId: "total_sugars" }), rec({ nutrientId: "sodium", extractionState: "needs_review" })];
    expect(canOpenResult(rows)).toBe(true);
    expect(pendingRows(rows).needsReview).toHaveLength(1);
    const lens = quickRows(rows, { kind: "servings", count: "1" });
    expect(lens.find((r) => r.nutrientId === "sodium")?.kind).not.toBe("calculated");
  });
});

describe("reopen without a new photo", () => {
  const base = { product: off.data.product, nutrients: [] };
  it("maps each product to a reopenable reference", () => {
    expect(recentRef({ ...base, scanId: "off:8901063139374" }, null)).toEqual({ kind: "barcode", ref: "8901063139374" });
    expect(recentRef({ ...base, scanId: "123e4567-e89b-12d3-a456-426614174000" }, null)).toEqual({ kind: "scan", ref: "123e4567-e89b-12d3-a456-426614174000" });
    expect(recentRef({ ...base, scanId: "cat:abc" }, null)).toEqual({ kind: "catalogue", ref: "abc" });
    expect(recentRef({ ...base, scanId: "sample-off-x" }, "barcode")).toEqual({ kind: "barcode", ref: "8901063139374" });
    expect(recentRef({ ...base, scanId: "s" }, "clear")).toEqual({ kind: "sample", ref: "clear" });
  });
  it("an unsaved local-only manual sample has no reopen reference", () => {
    expect(recentRef({ ...base, scanId: "manual-sample" }, null)).toBeNull();
  });
});

import { displayName } from "./productView";
describe("displayName", () => {
  it("never repeats the brand", () => {
    expect(displayName("Boost", "Boost")).toBe("Boost");
    expect(displayName("Britannia", "Good Day Cashew Cookies")).toBe("Britannia Good Day Cashew Cookies");
    expect(displayName("Horlicks", "Horlicks Lite")).toBe("Horlicks Lite");
    expect(displayName(null, null)).toBe("");
  });
});
