import { describe, expect, it } from "vitest";
import { compareTwo, type CompareSide } from "./compareTwo";
import { rec } from "./testkit";
import type { NutrientId } from "@/types/nutrition";

const side = (label: string, vals: Partial<Record<NutrientId, string>>, basis: "per_100g" | "per_100ml" = "per_100g", extra: Partial<CompareSide> = {}): CompareSide => ({
  label,
  categories: ["en:biscuits"],
  nutrients: Object.entries(vals).map(([id, v]) =>
    rec({ nutrientId: id as NutrientId, declaredValue: v, declaredUnit: id === "energy" ? "kcal" : id === "sodium" ? "mg" : "g", basis }),
  ),
  ...extra,
});

describe("compareTwo", () => {
  it("same basis: one row per nutrient, engine-formatted, no winner field", () => {
    const r = compareTwo(side("A", { total_sugars: "24", sodium: "300" }), side("B", { total_sugars: "12", sodium: "300" }));
    if (r.status !== "ok") throw new Error(r.status);
    expect(r.unit).toBe("g");
    expect(r.rows).toContainEqual({ nutrientId: "total_sugars", k: "both", a: "24.0 g", b: "12.0 g", same: false });
    expect(r.rows).toContainEqual({ nutrientId: "sodium", k: "both", a: "300 mg", b: "300 mg", same: true });
    expect(JSON.stringify(r)).not.toMatch(/winner|better|healthier/i);
  });
  it("per 100 g vs per 100 ml → can't compare (never across bases)", () => {
    expect(compareTwo(side("A", { total_sugars: "10" }), side("B", { total_sugars: "10" }, "per_100ml"))).toEqual({ status: "incompatible_basis", aUnit: "g", bUnit: "ml" });
  });
  it("a value missing on one side → 'missing', never 0", () => {
    const r = compareTwo(side("A", { total_sugars: "10", fibre: "3" }), side("B", { total_sugars: "8" }));
    if (r.status !== "ok") throw new Error(r.status);
    expect(r.rows).toContainEqual({ nutrientId: "fibre", k: "missing", missingOn: "b" });
  });
  it("unrelated, unclassifiable and dry-mix vs ready foods are not compared", () => {
    const a = side("A", { total_sugars: "10" });
    const b = side("B", { total_sugars: "8" }, "per_100g", { categories: ["en:chips"] });
    expect(compareTwo(a, b)).toEqual({ status: "not_comparable", reason: "different_food_group" });
    expect(compareTwo(a, { ...b, categories: [] })).toEqual({ status: "not_comparable", reason: "category_unknown" });
    const mix = side("Mix", { total_sugars: "40" }, "per_100g", { categories: ["en:beverages", "en:beverage-preparations"] });
    const drink = side("Drink", { total_sugars: "8" }, "per_100g", { categories: ["en:beverages", "en:ready-to-drink-beverages"] });
    expect(compareTwo(mix, drink)).toEqual({ status: "not_comparable", reason: "preparation_differs" });
  });
  it("the same item (by barcode) is never compared with itself", () => {
    const identity = { barcode: "8901063139374", name: "Bourbon", brand: "Britannia" };
    expect(compareTwo(side("A", { total_sugars: "1" }, "per_100g", { identity }), side("B", { total_sugars: "1" }, "per_100g", { identity }))).toEqual({ status: "same_product" });
  });
  it("a per-serving value is used only with a known serving quantity; the portion never crosses g and ml", () => {
    const serving = (servingQty: string | null): CompareSide => ({ label: "S", categories: ["en:biscuits"], nutrients: [rec({ nutrientId: "total_sugars", declaredValue: "6", basis: "per_serving", servingQty, servingUnit: "g" })] });
    const b = side("B", { total_sugars: "10" });
    const r = compareTwo(serving("30"), b, false, { value: "30", unit: "g" });
    if (r.status !== "ok") throw new Error(r.status);
    expect(r.rows).toContainEqual({ nutrientId: "total_sugars", k: "both", a: "6.0 g", b: "3.0 g", same: false });
    const unknown = compareTwo(serving(null), b);
    expect(unknown.status === "ok" ? unknown.rows[0] : unknown).toMatchObject({ k: "missing", missingOn: "a" });
    expect(compareTwo(serving("30"), b, false, { value: "200", unit: "ml" })).toMatchObject({ status: "ok", portion: "100" });
  });
  it("allergen differences only when both sources declare allergens", () => {
    const r = compareTwo(side("A", { total_sugars: "1" }, "per_100g", { allergens: ["en:milk", "en:gluten"] }), side("B", { total_sugars: "1" }, "per_100g", { allergens: ["en:gluten"] }));
    expect(r.status === "ok" && r.allergens).toEqual({ known: true, onlyA: ["milk"], onlyB: [] });
    const u = compareTwo(side("A", { total_sugars: "1" }, "per_100g", { allergens: ["en:milk"] }), side("B", { total_sugars: "1" }));
    expect(u.status === "ok" && u.allergens.known).toBe(false);
  });
  it("a suspicious record is flagged", () => {
    const r = compareTwo(side("A", { carbohydrate: "90", total_sugars: "0" }, "per_100g", { ingredients: "Dextrose (99%)" }), side("B", { total_sugars: "8", carbohydrate: "60" }));
    expect(r.status === "ok" && r.suspicious).toEqual(["a"]);
  });
  it("the same product in both slots → same_product", () => expect(compareTwo(side("A", {}), side("A", {}), true)).toEqual({ status: "same_product" }));
});
