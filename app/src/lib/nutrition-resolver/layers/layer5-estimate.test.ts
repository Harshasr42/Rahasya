import { describe, expect, it } from "vitest";
import { COMMON_FOODS, INGREDIENT_FOODS } from "@/data/refs/commonFoods";
import { calculate } from "@/nutrition/engine";
import { estimateFromFood, estimateFromIngredients, estimateStaple, findCommonFoods, commonFood } from "./layer5-estimate";

const get = (l: ReturnType<typeof estimateFromIngredients>, id: string) => l?.nutrients.find((n) => n.nutrientId === id);

describe("from an ingredient list", () => {
  // Real label (Britannia biscuit wording); a typical biscuit is about 480 kcal per 100 g.
  const l = estimateFromIngredients("Refined wheat flour (62%), sugar, palm oil, invert syrup, milk solids (2%), raising agents (503, 500), salt, emulsifier (322)");
  it("gives energy with a range that holds the usual biscuit, marked as an estimate", () => {
    const e = get(l, "energy")!;
    expect(Number(e.range!.low)).toBeLessThan(480);
    expect(Number(e.range!.high)).toBeGreaterThan(480);
    expect(e).toMatchObject({ source: "estimate", evidenceStatus: "estimated", basis: "per_100g" });
  });
  it("never estimates sugar, fat, saturated fat or sodium: checked against real labels, those were mostly wrong", () => {
    for (const id of ["total_sugars", "added_sugars", "total_fat", "saturated_fat", "sodium"]) expect(get(l, id), id).toBeUndefined();
  });
  it("printed shares are respected exactly", () => {
    const e = get(estimateFromIngredients("Sugar (60%), sunflower oil (40%)"), "energy")!;
    expect(Number(e.declaredValue)).toBe(586); // 0.6 × 387 + 0.4 × 884
  });
  it("a value that could be almost anything is left out, and nonsense gives nothing", () => {
    expect(get(estimateFromIngredients("Sugar, soy protein isolate"), "protein")).toBeUndefined(); // 0 to 44 g
    expect(estimateFromIngredients("Zorblax extract, permitted secret")).toBeNull();
    expect(estimateFromIngredients("Sugar (80%), wheat flour (70%)")).toBeNull();
    expect(estimateFromIngredients("")).toBeNull();
    expect(estimateFromIngredients(null)).toBeNull();
  });
});

describe("common foods (USDA)", () => {
  it("is found by everyday names, also half typed", () => {
    expect(findCommonFoods("samo")[0].id).toBe("samosa");
    expect(findCommonFoods("chapathi")[0].id).toBe("roti");
    expect(findCommonFoods("masala dosa")[0].id).toBe("masala_dosa");
    expect(findCommonFoods("xyz")).toEqual([]);
    expect(findCommonFoods(" ")).toEqual([]);
  });
  it("gives USDA's own value for a portion", () => {
    const e = estimateFromFood(commonFood("samosa")!).nutrients.find((n) => n.nutrientId === "energy")!;
    const c = calculate(e, { kind: "quantity", value: "100", unit: "g" });
    expect(!c.blocked && c.value.toString()).toBe("310");
  });
  it("every record is complete enough to use, with rising portions and unique ids", () => {
    for (const f of COMMON_FOODS) {
      expect(f.per100.slice(0, 7).every((v) => v !== null && v >= 0), f.id).toBe(true);
      expect(f.portions[0] < f.portions[1] && f.portions[1] < f.portions[2], f.id).toBe(true);
    }
    for (const list of [COMMON_FOODS, INGREDIENT_FOODS]) expect(new Set(list.map((f) => f.id)).size).toBe(list.length);
  });
});

describe("a pack of one plain food", () => {
  it("uses USDA's value for the staple itself", () => {
    expect(estimateStaple("Toor Dal (100%)", null)).toMatchObject({ layer: 2, origin: "estimate" });
    expect(estimateStaple(null, "Basmati Rice")).toBeNull(); // not a name we know exactly
    expect(estimateStaple(null, "Rice")).not.toBeNull();
  });
  it("a product that only contains it is not a staple", () => {
    expect(estimateStaple(null, "Rice Crackers")).toBeNull();
    expect(estimateStaple("Rice flour, salt", null)).toBeNull();
    expect(estimateStaple("Maltodextrin", null)).toBeNull();
  });
});
