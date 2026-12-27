// Field-by-field merge on a REAL captured record (Britannia Bourbon, Open Food Facts v3.6): gaps are filled, values are
// never replaced, a source that disagrees fills nothing, and an allergen from any source is never lost.
import { describe, expect, it } from "vitest";
import found from "../__fixtures__/off-v3.6-product-found.json";
import { mapProductV36 } from "@/lib/off/mapper";
import { rec } from "@/nutrition/testkit";
import type { NutrientId, NutrientRecord } from "@/types/nutrition";
import { ingredientFacts, mergeLayers, toPayload, type LayerResult } from "./merger";
import { coverage, getMissingRequiredFields, gs1Prefix, ProductNutritionPayloadZ } from "./schema";

const CODE = "8901063139374";
const mapped = mapProductV36(found.body, "2026-12-27T00:00:00Z");
if (mapped.kind !== "ok") throw new Error("fixture changed");
const without = (rows: NutrientRecord[], ...ids: NutrientId[]) => rows.map((n) => (ids.includes(n.nutrientId) ? { ...n, declaredValue: null, declaredUnit: null, unavailableReason: "not_extracted" as const } : n));
const off = (o: Partial<LayerResult> = {}): LayerResult => ({ layer: 2, origin: "open_food_facts", product: mapped.data.product, nutrients: mapped.data.nutrients, ingredients: "Wheat flour, sugar, palm oil", ...o });

const UNIT: Partial<Record<NutrientId, "kcal" | "mg">> = { energy: "kcal", sodium: "mg" };
const rows = (v: Partial<Record<NutrientId, string>>, o: Partial<NutrientRecord> = {}) =>
  Object.entries(v).map(([id, value]) => rec({ nutrientId: id as NutrientId, declaredValue: value, declaredUnit: UNIT[id as NutrientId] ?? "g", basis: "per_100g", servingQty: null, servingUnit: null, ...o }));
const layer = (origin: LayerResult["origin"], n: NutrientRecord[], o: Partial<LayerResult> = {}): LayerResult => ({ layer: origin === "web" ? 3 : origin === "your_packet" ? 4 : origin === "estimate" ? 5 : 1, origin, product: {}, nutrients: n, ingredients: null, ...o });
const value = (m: ReturnType<typeof mergeLayers>, id: NutrientId) => m.nutrients.find((n) => n.nutrientId === id && n.declaredValue !== null)?.declaredValue;

describe("mergeLayers", () => {
  it("a partial Layer 2 hit is filled by Layer 3 without replacing anything", () => {
    const partial = off({ nutrients: without(mapped.data.nutrients, "added_sugars", "sodium"), ingredients: null });
    const web = layer("web", rows({ energy: "495", protein: "5", total_sugars: "37.2", added_sugars: "35", sodium: "120" }), { ingredients: "Wheat flour, sugar, milk solids" });
    const m = mergeLayers([web, partial]); // the order they arrive in does not matter
    const p = toPayload(m, CODE)!;
    expect(p).toMatchObject({ energy_kcal: 493.5, total_sugar_g: 37, added_sugar_g: 35, sodium_mg: 120, confidence_badge: "live_decoded", source_layer: 2 });
    expect(p.field_sources).toMatchObject({ energy_kcal: { layer: 2, origin: "open_food_facts" }, added_sugar_g: { layer: 3, origin: "web" }, ingredients_raw: { layer: 3, origin: "web" } });
    expect(getMissingRequiredFields(p)).toEqual([]);
    expect(ProductNutritionPayloadZ.safeParse(p).success).toBe(true);
  });

  it("a source that disagrees on what both state fills nothing, and says where it differs", () => {
    const partial = off({ nutrients: without(mapped.data.nutrients, "added_sugars") });
    const other = layer("one_person", rows({ energy: "490", total_sugars: "12", added_sugars: "8" }));
    const m = mergeLayers([partial, other]);
    // One person's own label outranks Open Food Facts, so it leads; the record that contradicts it is kept out.
    expect(value(m, "total_sugars")).toBe("12");
    expect(m.refused).toEqual([{ origin: "open_food_facts", nutrients: ["total_sugars"] }]);
    expect(value(m, "protein")).toBeUndefined();
  });

  it("another pack must match on two shared values; small differences are enough to refuse it", () => {
    const partial = off({ nutrients: without(mapped.data.nutrients, "added_sugars") });
    const same = layer("other_pack", rows({ energy: "494", protein: "5", added_sugars: "35" }));
    const recipe = layer("other_pack", rows({ energy: "494", protein: "2.7", added_sugars: "35" })); // the real 120 g record's protein
    const thin = layer("other_pack", rows({ energy: "494", added_sugars: "35" }));
    expect(value(mergeLayers([partial, same]), "added_sugars")).toBe("35");
    expect(toPayload(mergeLayers([partial, same]), CODE)!.confidence_badge).toBe("estimated"); // weakest value shown
    expect(mergeLayers([partial, recipe]).refused).toEqual([{ origin: "other_pack", nutrients: ["protein"] }]);
    expect(mergeLayers([partial, thin]).refused).toEqual([{ origin: "other_pack", nutrients: [] }]);
  });

  it("an estimate never mixes with label values, and stands alone only when nothing else has nutrition", () => {
    const est = layer("estimate", rows({ energy: "480", added_sugars: "20" }));
    const partial = off({ nutrients: without(mapped.data.nutrients, "added_sugars") });
    expect(value(mergeLayers([partial, est]), "added_sugars")).toBeUndefined();
    expect(toPayload(mergeLayers([off({ nutrients: [] }), est]), CODE)).toMatchObject({ energy_kcal: 480, confidence_badge: "estimated", source_layer: 5 });
  });

  it("per 100 ml and per 100 g are never mixed", () => {
    const drink = layer("one_person", rows({ energy: "45", total_sugars: "11" }, { basis: "per_100ml" }));
    const wrong = off({ nutrients: rows({ energy: "45", protein: "0.1" }) });
    const m = mergeLayers([drink, wrong]);
    expect(m.refused[0].origin).toBe("open_food_facts");
    expect(toPayload(m, CODE)).toMatchObject({ basis: "per_100ml", protein_g: null });
  });

  it("an allergen from any source is kept; only a trusted record of this product can clear one", () => {
    const packet = layer("your_packet", rows({ energy: "493" }), { ingredients: "Wheat flour, sugar" });
    const m = mergeLayers([packet, off({ ingredients: "Wheat flour, milk solids", tracesTags: ["en:nuts"] })]);
    expect(m.ingredients).toMatchObject({ text: "Wheat flour, sugar", origin: "your_packet" });
    expect(toPayload(m, CODE)).toMatchObject({ allergens: ["milk", "wheat_gluten"], allergens_may_contain: ["tree_nut"], allergens_checked: true });
    for (const origin of ["web", "other_pack", "one_person"] as const)
      expect(toPayload(mergeLayers([layer(origin, rows({ energy: "493" }), { ingredients: "Rice, salt" })]), CODE)!.allergens_checked, origin).toBe(false);
  });

  it("a refused web page's ingredients are left out: it is probably another product", () => {
    const web = layer("web", rows({ energy: "100", protein: "20" }), { ingredients: "Peanuts" });
    expect(mergeLayers([off(), web]).warn.ingredients).not.toContain("Peanuts");
  });

  it("one refused pack does not silence another pack's allergens; a same-barcode record always warns", () => {
    const partial = off({ nutrients: without(mapped.data.nutrients, "added_sugars") });
    const wrong = layer("other_pack", rows({ energy: "100", protein: "20" }), { ingredients: "Prawns" });
    const right = layer("other_pack", rows({ energy: "494", protein: "5", added_sugars: "35" }), { ingredients: "Wheat flour, groundnut" });
    expect(toPayload(mergeLayers([partial, wrong, right]), CODE)!.allergens).toEqual(["peanut", "wheat_gluten"]);
    const packet = layer("your_packet", rows({ energy: "100", protein: "20" }), { ingredients: "Rice" });
    const m = mergeLayers([packet, off({ ingredients: "Wheat flour" })]);
    expect(m.refused.map((r) => r.origin)).toEqual(["open_food_facts"]);
    expect(toPayload(m, CODE)!.allergens).toEqual(["wheat_gluten"]);
  });

  it("matched people give the internal verified badge, locked, with the number of people", () => {
    const m = mergeLayers([layer("matched_people", rows({ energy: "493" }), { people: 2 })]);
    expect(toPayload(m, CODE)).toMatchObject({ confidence_badge: "verified", is_locked: true, scan_count: 2 });
  });

  it("nothing found anywhere → null, never an invented record", () => {
    expect(toPayload(mergeLayers([]), CODE)).toBeNull();
  });
});

describe("what is missing", () => {
  const p = toPayload(mergeLayers([off()]), CODE)!;
  it("a legal omission is not missing: saturated fat at 0.5 % fat or less, added sugar when there is no sugar", () => {
    expect(getMissingRequiredFields({ ...p, saturated_fat_g: null, fat_g: 0.5 })).toEqual([]);
    expect(getMissingRequiredFields({ ...p, saturated_fat_g: null, fat_g: 0.6 })).toEqual(["saturated_fat_g"]);
    expect(getMissingRequiredFields({ ...p, added_sugar_g: null, total_sugar_g: 0 })).toEqual([]);
    expect(getMissingRequiredFields({ ...p, added_sugar_g: null })).toEqual(["added_sugar_g"]);
  });
  it("coverage: complete, main (opens at once), partial, none", () => {
    expect(coverage(p)).toBe("complete");
    expect(coverage({ ...p, added_sugar_g: null, ingredients_raw: null })).toBe("main");
    expect(coverage({ ...p, sodium_mg: null })).toBe("partial");
    expect(coverage(toPayload(mergeLayers([off({ nutrients: [] })]), CODE)!)).toBe("none"); // ingredients only
  });
  it("the company digits: same company for two pack sizes, none for EAN-8 or a shop's own code", () => {
    expect(gs1Prefix(CODE)).toBe("8901063");
    expect(gs1Prefix("8901063139206")).toBe("8901063");
    expect(gs1Prefix("89009802")).toBeNull();
    expect(gs1Prefix("2000000000015")).toBeNull();
    expect(gs1Prefix(null)).toBeNull();
  });
});

describe("ingredientFacts", () => {
  it("reads INS numbers, palm oil, less familiar sugar names and marker additives from the text", () => {
    const f = ingredientFacts("Wheat flour, sugar, palmolein, invert syrup, liquid glucose, emulsifiers (322, 471), colour (INS 1520), vitamins 500 mg");
    expect(f.additives_ins).toEqual(["322", "471", "1520"]);
    expect(f.flags).toEqual(["palm_oil", "hidden_sugars", "ultra_processed_markers"]);
    expect(f.ingredients_list[0]).toBe("Wheat flour");
  });
  it("plain food raises no flag; no text gives nothing", () => {
    expect(ingredientFacts("Peanuts, jaggery, salt").flags).toEqual([]);
    expect(ingredientFacts(null)).toEqual({ ingredients_list: [], additives_ins: [], flags: [] });
  });
});
