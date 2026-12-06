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
