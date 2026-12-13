import { describe, expect, it } from "vitest";
import { checkSanity, firstIngredient, isSugarName } from "./sanity";
import { rec } from "./testkit";
import type { NutrientId, NutrientRecord } from "@/types/nutrition";
import glucon from "@/lib/__fixtures__/rahasya-compare-candidate-glucond.json";

/** Per-100 g record set from a compact map; values as printed strings. */
function per100(values: Partial<Record<NutrientId, string>>, unit: Partial<Record<NutrientId, "g" | "mg" | "kcal" | "kJ">> = {}): NutrientRecord[] {
  return Object.entries(values).map(([id, v]) =>
    rec({ nutrientId: id as NutrientId, declaredValue: v, declaredUnit: unit[id as NutrientId] ?? (id === "energy" ? "kcal" : "g"), basis: "per_100g" }),
  );
}

describe("SANITY_V1 — Glucon-D regression (real captured community record)", () => {
  const p = glucon.product as unknown as { nutrients: NutrientRecord[]; ingredients: string };
  it("flags 0 g sugars when dextrose is the first ingredient and carbohydrate ≈ energy/4", () => {
    const r = checkSanity(p.nutrients, p.ingredients);
    expect(r.state).toBe("suspicious");
    expect(r.findings.map((f) => f.code)).toContain("zero_sugar_but_sugar_ingredient");
    const f = r.findings.find((x) => x.code === "zero_sugar_but_sugar_ingredient")!;
    expect(f.detail.first.toLowerCase()).toContain("dextrose");
    expect(f.detail.carbs).toBe("90");
  });
  it("keeps the original values untouched", () => {
    const before = JSON.stringify(p.nutrients);
    checkSanity(p.nutrients, p.ingredients);
    expect(JSON.stringify(p.nutrients)).toBe(before);
  });
});

describe("SANITY_V1 — legitimate products are NOT flagged", () => {
  it("high-fibre biscuit (fibre inside carbohydrate at ~2 kcal/g)", () => {
    const r = checkSanity(per100({ energy: "430", protein: "9", carbohydrate: "65", total_sugars: "14", total_fat: "15", saturated_fat: "7", fibre: "12" }), "Whole wheat flour (atta) (52%), sugar, edible vegetable oil, wheat bran");
    expect(r.state).toBe("consistent");
  });
  it("sugar-free product with polyols (maltitol counted at well under 4 kcal/g)", () => {
    const r = checkSanity(per100({ energy: "290", protein: "6", carbohydrate: "62", total_sugars: "0.5", total_fat: "15", saturated_fat: "9" }), "Maltitol (40%), cocoa butter, milk solids, emulsifier (322)");
    expect(r.state).toBe("consistent");
  });
  it("plain starch with 0 g sugar (no sugar ingredient) is consistent", () => {
    const r = checkSanity(per100({ energy: "362", protein: "0.3", carbohydrate: "90", total_sugars: "0", total_fat: "0.1" }), "Corn starch");
    expect(r.state).toBe("consistent");
  });
  it("values within label rounding (sugars 0.4 g over carbohydrate) pass", () => {
    const r = checkSanity(per100({ carbohydrate: "10", total_sugars: "10.4" }));
    expect(r.findings).toHaveLength(0);
  });
  it("kJ energy is converted before checking", () => {
    const r = checkSanity(per100({ energy: "1674", protein: "6", carbohydrate: "70", total_fat: "12" }, { energy: "kJ" }));
    expect(r.state).toBe("consistent");
  });
});

describe("SANITY_V1 — hard checks", () => {
  it.each([
    [{ carbohydrate: "20", total_sugars: "30" }, "sugars_exceed_carbohydrate"],
    [{ total_fat: "5", saturated_fat: "8" }, "saturated_exceeds_fat"],
    [{ total_fat: "5", trans_fat: "6" }, "trans_exceeds_fat"],
    [{ total_sugars: "5", added_sugars: "9" }, "added_exceeds_total_sugars"],
    [{ protein: "120" }, "impossible_amount"],
    [{ energy: "1200" }, "impossible_amount"],
  ] as const)("%o → %s", (values, code) => {
    const r = checkSanity(per100(values));
    expect(r.state).toBe("suspicious");
    expect(r.findings.map((f) => f.code)).toContain(code);
  });
  it("sodium in mg is converted (45000 mg/100 g is impossible)", () => {
    expect(checkSanity(per100({ sodium: "45000" }, { sodium: "mg" })).findings[0].code).toBe("impossible_amount");
  });
  it("energy far below the Atwater estimate is flagged", () => {
    const r = checkSanity(per100({ energy: "100", protein: "10", carbohydrate: "60", total_fat: "20" }));
    expect(r.findings.map((f) => f.code)).toContain("energy_mismatch");
  });
  it("energy far above the estimate is flagged", () => {
    const r = checkSanity(per100({ energy: "800", protein: "5", carbohydrate: "50", total_fat: "10" }));
    expect(r.findings.map((f) => f.code)).toContain("energy_mismatch");
  });
});

describe("SANITY_V1 — insufficient data", () => {
  it("no values at all", () => expect(checkSanity([]).state).toBe("insufficient_data"));
  it("only sodium declared", () => expect(checkSanity(per100({ sodium: "300" }, { sodium: "mg" })).state).toBe("insufficient_data"));
  it("missing values are never treated as 0 (no carbs → no sugar check)", () => {
    const r = checkSanity(per100({ total_sugars: "0" }), "Sugar, cocoa");
    expect(r.findings).toHaveLength(0);
  });
});

describe("SANITY_V2 — the label against itself", () => {
  const ps = (id: NutrientId, v: string, unit: "g" | "mg" | "kcal" | "kJ" = "g", qty = "30") => rec({ nutrientId: id, printedName: id, declaredValue: v, declaredUnit: unit, basis: "per_serving", servingQty: qty, servingUnit: "g" });
  const p100 = (id: NutrientId, v: string, unit: "g" | "mg" | "kcal" | "kJ" = "g") => rec({ nutrientId: id, printedName: id, declaredValue: v, declaredUnit: unit, basis: "per_100g" });
  const codes = (r: ReturnType<typeof checkSanity>) => r.findings.map((f) => f.code);

  it.each([
    ["matching columns", [p100("sodium", "450", "mg"), ps("sodium", "135", "mg")], false],
    ["rounded per-serving value (fat 4.4 → 4)", [p100("total_fat", "14.6"), ps("total_fat", "4")], false],
    ["mg per 100 g vs g per serving", [p100("sodium", "450", "mg"), ps("sodium", "0.14")], false],
    ["per-serving sodium twice what per-100 implies", [p100("sodium", "450", "mg"), ps("sodium", "270", "mg")], true],
    ["per-serving sugar copied from the per-100 column", [p100("total_sugars", "30"), ps("total_sugars", "30")], true],
  ] as const)("columns: %s", (_, rows, flagged) => {
    expect(codes(checkSanity([...rows])).includes("columns_disagree")).toBe(flagged);
  });
  it("columns: keeps the exact printed values", () => {
    const f = checkSanity([p100("sodium", "450", "mg"), ps("sodium", "270", "mg")]).findings.find((x) => x.code === "columns_disagree")!;
    expect(f.detail).toEqual({ name: "sodium", per100: "450 mg", base: "100 g", serving: "30 g", perServing: "270 mg" });
    expect(f.nutrients).toEqual(["sodium"]);
  });

  it.each([
    ["1674", "400", false],
    ["1674", "500", true],
  ])("energy units: %s kJ vs %s kcal", (kj, kcal, flagged) => {
    expect(codes(checkSanity([p100("energy", kj, "kJ"), p100("energy", kcal, "kcal")])).includes("energy_units_disagree")).toBe(flagged);
  });

  it.each([
    ["1.1", "450", "mg", false],
    ["0.1", "40", "mg", false],
    ["0.5", "450", "mg", true],
    ["2", "0.4", "g", true],
  ] as const)("salt %s g vs sodium %s %s", (salt, sodium, unit, flagged) => {
    expect(codes(checkSanity([p100("salt", salt), p100("sodium", sodium, unit)])).includes("salt_sodium_disagree")).toBe(flagged);
  });

  it("serving larger than the pack", () => {
    const r = checkSanity([rec({ basis: "per_serving", servingQty: "250", servingUnit: "g", netQty: "200", netUnit: "g" })]);
    expect(codes(r)).toContain("net_vs_serving_impossible");
    expect(checkSanity([rec({ servingQty: "30", servingUnit: "g", netQty: "200", netUnit: "g" })]).findings).toHaveLength(0);
  });

  describe("allergen statement vs ingredients", () => {
    const run = (statement: string, ingredients: string) => codes(checkSanity([], ingredients, { allergenStatement: statement }));
    it("agreeing statement is not flagged", () => expect(run("Contains: Wheat, Milk. May contain nuts.", "Wheat flour (maida), sugar, milk solids, salt")).toEqual([]));
    it("statement names an allergen the list lacks", () => expect(run("Contains: Milk, Soy", "Sugar, cocoa, milk solids")).toEqual(["allergen_statement_not_in_ingredients"]));
    it("list names an allergen the statement lacks", () => expect(run("Contains: Wheat", "Wheat flour, sugar, whey powder")).toEqual(["allergen_in_ingredients_not_in_statement"]));
    it("cocoa butter is not milk", () => expect(run("Contains: Wheat", "Wheat flour, sugar, cocoa butter")).toEqual([]));
    it("a may-contain mention covers the group", () => expect(run("Contains: Wheat. May contain milk.", "Wheat flour, milk solids")).toEqual([]));
    it("no statement or no list → no check", () => {
      expect(codes(checkSanity([], "Wheat flour, whey"))).toEqual([]);
      expect(run("Contains: Milk", "")).toEqual([]);
    });
    it("words and the statement are quoted as printed", () => {
      const f = checkSanity([], "Wheat flour, whey", { allergenStatement: "Contains: Wheat" }).findings[0];
      expect(f.detail).toEqual({ statement: "Contains: Wheat", words: "whey" });
    });
  });

  it.each([
    ["green", "Wheat flour, egg powder, sugar", true],
    ["green", "Wheat flour, eggless custard powder", false],
    ["brown", "Wheat flour, egg powder", false],
    ["green", "Sugar, gelatine, colour", true],
  ] as const)("veg mark %s + %s", (mark, ingredients, flagged) => {
    expect(codes(checkSanity([], ingredients, { vegMark: mark })).includes("veg_mark_conflict")).toBe(flagged);
  });
  it("a label conflict alone makes the record suspicious", () => {
    expect(checkSanity([], "Egg powder", { vegMark: "green" }).state).toBe("suspicious");
  });
});

describe("ingredient helpers", () => {
  it.each([
    ["Dextrose (Glucose) (99.4%), Minerals", "Dextrose"],
    ["Ingredients: Sugar, wheat flour", "Sugar"],
    ["Wheat flour (maida) [refined, 60%], sugar", "Wheat flour"],
    ["", null],
  ])("firstIngredient(%s)", (t, want) => expect(firstIngredient(t)).toBe(want));
  it("matches sugar names as whole words only", () => {
    expect(isSugarName("Liquid glucose")).toBe(true);
    expect(isSugarName("Sugarcane fibre")).toBe(false);
    expect(isSugarName("Wheat flour")).toBe(false);
  });
});
