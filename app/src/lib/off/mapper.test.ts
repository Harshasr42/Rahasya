// Mapper tests against REAL staging fixtures (captured 2026-12-05 by scripts/off-capture.mjs) + derived edge cases.
import { describe, expect, it } from "vitest";
import found from "../__fixtures__/off-v3.6-product-found.json";
import notFound from "../__fixtures__/off-v3.6-product-not-found.json";
import noNutrition from "../__fixtures__/off-v3.6-product-no-nutrition.json";
import search from "../__fixtures__/off-v2-search-biscuits-india.json";
import searchLt from "../__fixtures__/off-v2-search-biscuits-india-sugars-lt-20-opsyntax.json";
import { isNotFoundV36, mapProductV36, mapSearchProduct, OffSearchZ, parseServing } from "./mapper";
import { calculate } from "@/nutrition/engine";
import { EVIDENCE_RANK } from "@/types/nutrition";

const AT = "2026-12-05T10:00:00.000Z";
const clone = <T,>(x: T): T => structuredClone(x);
type Body = { status: string; product: Record<string, unknown> & { nutrition: { input_sets: Record<string, unknown>[] } } };
const body = () => clone(found.body) as unknown as Body;
const value = (r: ReturnType<typeof mapProductV36>, id: string) =>
  r.kind === "unrecognised_schema" ? undefined : r.data?.nutrients.find((n) => n.nutrientId === id);

describe("OFF v3.6 product read — real fixture (Britannia Bourbon 8901063139374)", () => {
  const r = mapProductV36(found.body, AT);
  it("maps the observed envelope; values copied exactly as value_string, per 100 g", () => {
    expect(r.kind).toBe("ok");
    if (r.kind !== "ok") return;
    const d = r.data;
    expect(d.product).toMatchObject({ name: "BOURBON", brand: "Britannia", barcode: "8901063139374", netQty: "60", netUnit: "g", dataSource: "open_food_facts", retrievedAt: AT });
    expect(value(r, "total_sugars")).toMatchObject({ declaredValue: "37", declaredUnit: "g", basis: "per_100g" });
    expect(value(r, "energy")).toMatchObject({ declaredValue: "493.5", declaredUnit: "kcal" });
    expect(value(r, "added_sugars")?.declaredValue).toBe("35.1");
    expect(d.countriesTags).toContain("en:india");
    expect(d.product.category).toBe("en:chocolate-biscuits");
  });
  it("sodium and salt are kept separately, exactly as given (never derived)", () => {
    expect(value(r, "sodium")).toMatchObject({ declaredValue: "0.119", declaredUnit: "g" });
    expect(value(r, "salt")).toMatchObject({ declaredValue: "0.2975", declaredUnit: "g" });
  });
  it("serving_size '10' has no unit → ambiguous → no serving size (never invented)", () => {
    if (r.kind !== "ok") throw new Error();
    expect(r.data.product.servingQty).toBeNull();
    expect(parseServing("10")).toBeNull();
    expect(parseServing("30 g")).toEqual({ qty: "30", unit: "g" });
  });
  it("every value is community data: external_record, never verified, provenance present", () => {
    if (r.kind !== "ok") throw new Error();
    for (const n of r.data.nutrients) {
      expect(n.source).toBe("open_food_facts");
      expect(n.evidenceStatus).toBe("external_community");
      expect(n.extractionState).toBe("external_record");
      expect(EVIDENCE_RANK[n.evidenceStatus]).toBe(0);
      expect(n.capturedAt).toBe(AT);
    }
  });
  it("missing nutrients stay null with a reason — never zero — and cannot be calculated", () => {
    const fibre = value(r, "fibre");
    expect(fibre).toMatchObject({ declaredValue: null, unavailableReason: "not_extracted" });
    expect(calculate(fibre!, { kind: "quantity", value: "30", unit: "g" }).blocked).toBe(true);
  });
  it("feeds the engine: 37 g/100 g × 30 g ÷ 100 = 11.1 g", () => {
    const c = calculate(value(r, "total_sugars")!, { kind: "quantity", value: "30", unit: "g" });
    expect(c.blocked ? null : c.value.toString()).toBe("11.1");
  });
});

describe("OFF v3.6 — rejection and incompleteness", () => {
  it("real record with `nutrition: {}` and no name → identified, no packaging nutrition (photo needed), nothing invented", () => {
    const r = mapProductV36(noNutrition.body, AT);
    expect(r).toMatchObject({ kind: "incomplete", reason: "no_packaging_nutrition" });
    if (r.kind === "incomplete") {
      expect(r.data?.nutrients).toEqual([]);
      expect(r.data?.product).toMatchObject({ barcode: "8901234567890", name: null, brand: null, netQty: null });
    }
  });
  it("observed not-found envelope is recognised", () => {
    expect(notFound.status).toBe(404);
    expect(isNotFoundV36(notFound.body)).toBe(true);
    expect(mapProductV36(notFound.body, AT).kind).toBe("unrecognised_schema");
  });
  it("unknown schema_version → unrecognised_schema", () => {
    const b = body();
    b.product.schema_version = 1005;
    expect(mapProductV36(b, AT)).toEqual({ kind: "unrecognised_schema", detail: "schema_version 1005" });
  });
  it("legacy flat nutriments without nutrition.input_sets → no packaging nutrition (not guessed)", () => {
    const b = body();
    delete (b.product as Record<string, unknown>).nutrition;
    (b.product as Record<string, unknown>).nutriments = { sugars_100g: 37 };
    const r = mapProductV36(b, AT);
    expect(r).toMatchObject({ kind: "incomplete", reason: "no_packaging_nutrition" });
  });
  it("garbage body → unrecognised_schema", () => {
    expect(mapProductV36({ hello: 1 }, AT).kind).toBe("unrecognised_schema");
    expect(mapProductV36(null, AT).kind).toBe("unrecognised_schema");
  });
  it("non-packaging or prepared input sets are ignored", () => {
    const b = body();
    b.product.nutrition.input_sets[0].source = "estimate";
    expect(mapProductV36(b, AT)).toMatchObject({ kind: "incomplete", reason: "no_packaging_nutrition" });
    const c = body();
    c.product.nutrition.input_sets[0].preparation = "prepared";
    expect(mapProductV36(c, AT)).toMatchObject({ kind: "incomplete", reason: "no_packaging_nutrition" });
  });
  it("per 100g with a non-100 quantity or ml unit → unrecognised", () => {
    const b = body();
    b.product.nutrition.input_sets[0].per_quantity = 30;
    expect(mapProductV36(b, AT).kind).toBe("unrecognised_schema");
    const c = body();
    c.product.nutrition.input_sets[0].per_unit = "ml";
    expect(mapProductV36(c, AT).kind).toBe("unrecognised_schema");
  });
  it("per 100 ml set maps to per_100ml", () => {
    const b = body();
    Object.assign(b.product.nutrition.input_sets[0], { per: "100ml", per_unit: "ml" });
    b.product.product_quantity_unit = "ml";
    expect(value(mapProductV36(b, AT), "total_sugars")?.basis).toBe("per_100ml");
  });
  it("salt-only record: sodium stays missing (not computed from salt)", () => {
    const b = body();
    delete (b.product.nutrition.input_sets[0].nutrients as Record<string, unknown>).sodium;
    const r = mapProductV36(b, AT);
    expect(r.kind).toBe("incomplete");
    expect(value(r, "sodium")?.declaredValue).toBeNull();
    expect(value(r, "salt")?.declaredValue).toBe("0.2975");
    if (r.kind === "incomplete") expect(r.data?.missingEssentials).toEqual(["sodium"]);
  });
  it("unknown or wrong-kind units are not used", () => {
    const b = body();
    (b.product.nutrition.input_sets[0].nutrients as Record<string, { unit: string }>).sugars.unit = "%";
    (b.product.nutrition.input_sets[0].nutrients as Record<string, { unit: string }>)["energy-kcal"].unit = "g";
    const r = mapProductV36(b, AT);
    expect(value(r, "total_sugars")?.declaredValue).toBeNull();
    // kcal unusable → falls back to the kJ value only if present in the set (it is not, in this fixture)
    expect(value(r, "energy")?.declaredValue).toBeNull();
  });
  it("negative / non-decimal value strings are not used", () => {
    const b = body();
    (b.product.nutrition.input_sets[0].nutrients as Record<string, { value_string: string }>).sugars.value_string = "-3";
    expect(value(mapProductV36(b, AT), "total_sugars")?.declaredValue).toBeNull();
  });
});

describe("OFF v2 search — real fixture (biscuits, India)", () => {
  const s = OffSearchZ.parse(search.body);
  const mapped = s.products.map((p) => mapSearchProduct(p, AT));
  it("observed envelope; count is the number of records matching the query", () => {
    expect(s.count).toBe(350);
    expect(s.products.length).toBe(10);
  });
  it("maps per-100 g community candidates with exact values and India tag", () => {
    const goodDay = mapped.find((m) => m?.barcode === "8901063093287");
    expect(goodDay).toBeTruthy();
    expect(goodDay!).toMatchObject({ name: "Good Day Cashew Cookies", netQty: "200", netUnit: "g", evidenceStatus: "external_community" });
    expect(goodDay!.nutrients.find((n) => n.nutrientId === "total_sugars")).toMatchObject({ declaredValue: "22", declaredUnit: "g", basis: "per_100g" });
    expect(goodDay!.countriesTags).toContain("en:india");
  });
  it("records without a pack size (Marie Gold, Nutri choice) are excluded, not given an invented size", () => {
    expect(mapped.find((m) => m?.barcode === "8901063023901")).toBeUndefined();
    expect(mapped.find((m) => m?.barcode === "8901063142428")).toBeUndefined();
    expect(mapped.filter(Boolean)).toHaveLength(8);
  });
  it("nutrient filters were NOT applied by staging (both syntaxes) — values above the limit came back", () => {
    const lt = OffSearchZ.parse(searchLt.body);
    expect(lt.count).toBe(350);
    const sugars = lt.products.map((p) => (p as { nutriments?: Record<string, number> }).nutriments?.sugars_100g ?? 0);
    expect(sugars.some((v) => v >= 20)).toBe(true);
  });
  it("rejects ambiguous candidates: liquid pack declared per 100 g, missing identity", () => {
    expect(mapSearchProduct({ code: "8901234567890", product_name: "Juice", brands: "X", product_quantity: 200, product_quantity_unit: "ml", nutrition_data_per: "100g", nutriments: {} }, AT)).toBeNull();
    expect(mapSearchProduct({ code: "8901234567890", nutrition_data_per: "100g" }, AT)).toBeNull();
    expect(mapSearchProduct({ code: "12", product_name: "A", brands: "B", product_quantity: 10, product_quantity_unit: "g", nutrition_data_per: "100g" }, AT)).toBeNull();
  });
});
