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
  it("different categories are reported; unknown when one side has none", () => {
    const a = side("A", { total_sugars: "10" });
    const b = side("B", { total_sugars: "8" }, "per_100g", { categories: ["en:chips"] });
    expect(compareTwo(a, b).status === "ok" && (compareTwo(a, b) as { category: string }).category).toBe("different");
    expect((compareTwo(a, { ...b, categories: [] }) as { category: string }).category).toBe("unknown");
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
