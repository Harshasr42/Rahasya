// Physics checks: impossible totals, a per-serving column read as per 100 g (and the reverse), and what may be shared.
import { describe, expect, it } from "vitest";
import { rec } from "@/nutrition/testkit";
import type { NutrientId, NutrientRecord } from "@/types/nutrition";
import { applyBasisFix, per100Values, validateNutritionPhysics } from "./validator";

type V = Partial<Record<NutrientId, string>>;
const UNIT: Partial<Record<NutrientId, "kcal" | "mg">> = { energy: "kcal", sodium: "mg" };
const rows = (v: V, o: Partial<NutrientRecord> = {}) => Object.entries(v).map(([id, value]) => rec({ nutrientId: id as NutrientId, declaredValue: value, declaredUnit: UNIT[id as NutrientId] ?? "g", basis: "per_100g", servingQty: "25", servingUnit: "g", ...o }));
/** A biscuit: 7×4 + 68×4 + 20×9 = 480 kcal. */
const BISCUIT: V = { energy: "480", protein: "7", carbohydrate: "68", total_sugars: "22", added_sugars: "20", total_fat: "20", saturated_fat: "9", sodium: "300" };
/** The same biscuit per 25 g serving. */
const SERVING: V = { energy: "120", protein: "1.75", carbohydrate: "17", total_sugars: "5.5", added_sugars: "5", total_fat: "5", saturated_fat: "2.25", sodium: "75" };

describe("validateNutritionPhysics", () => {
  it("a consistent label passes", () => {
    expect(validateNutritionPhysics(rows(BISCUIT))).toMatchObject({ ok: true, impossible: false, basisFix: null });
  });
  it.each<[string, V]>([
    ["protein + carbohydrate + fat over 105 g", { ...BISCUIT, protein: "30" }],
    ["added sugar above total sugar", { ...BISCUIT, added_sugars: "30" }],
    ["sugar above carbohydrate", { ...BISCUIT, total_sugars: "75" }],
    ["saturated fat above fat", { ...BISCUIT, saturated_fat: "25" }],
    ["a negative value", { ...BISCUIT, sodium: "-5" }],
  ])("%s is impossible: never shown as an answer or shared", (_name, v) => {
    expect(validateNutritionPhysics(rows(v))).toMatchObject({ ok: false, impossible: true });
  });
  it("energy far from the macros is not ok, but not impossible: the label itself may be wrong", () => {
    expect(validateNutritionPhysics(rows({ ...BISCUIT, energy: "300" }))).toMatchObject({ ok: false, impossible: false, basisFix: null });
  });
  it("a row under review, or too little to check, is not ok", () => {
    expect(validateNutritionPhysics(rows(BISCUIT).map((r, i) => (i ? r : { ...r, extractionState: "needs_review" }))).ok).toBe(false);
    expect(validateNutritionPhysics(rows({ sodium: "300" })).ok).toBe(false);
  });
  it("a high-fibre or polyol product is not rejected by a plain 4/4/9 rule", () => {
    expect(validateNutritionPhysics(rows({ energy: "308", protein: "10", carbohydrate: "60", total_sugars: "1", total_fat: "8", fibre: "22" })).ok).toBe(true);
    expect(validateNutritionPhysics(rows({ energy: "250", protein: "6", carbohydrate: "80", total_sugars: "1", total_fat: "4" }), "Maltitol, wheat flour").ok).toBe(true); // 34 % below 4/4/9
  });
});

describe("per serving read as per 100, and the reverse", () => {
  it("energy per 100 g with macros per serving: every other row is per serving", () => {
    const mixed = rows({ ...SERVING, energy: "480" });
    const r = validateNutritionPhysics(mixed);
    expect(r.ok).toBe(false);
    expect(r.basisFix).toMatchObject({ from: "per_100g", to: "per_serving" });
    expect(r.basisFix!.nutrients).not.toContain("energy");
    const fixed = applyBasisFix(mixed, r.basisFix!);
    expect(fixed.map((x) => x.declaredValue)).toEqual(mixed.map((x) => x.declaredValue)); // printed numbers untouched
    expect(per100Values(fixed)).toEqual({ basis: "per_100g", values: { energy_kcal: 480, protein_g: 7, carbs_g: 68, total_sugar_g: 22, added_sugar_g: 20, fat_g: 20, saturated_fat_g: 9, sodium_mg: 300 } });
  });
  it("macros per 100 g with energy per serving: only the energy row is wrong", () => {
    expect(validateNutritionPhysics(rows({ ...BISCUIT, energy: "120" })).basisFix).toEqual({ nutrients: ["energy"], from: "per_100g", to: "per_serving" });
  });
  it("a serving that weighs less than its own protein, carbohydrate and fat is really per 100 g", () => {
    const r = validateNutritionPhysics(rows(BISCUIT, { basis: "per_serving" }));
    expect(r).toMatchObject({ ok: false, basisFix: { from: "per_serving", to: "per_100g" } });
    expect(validateNutritionPhysics(applyBasisFix(rows(BISCUIT, { basis: "per_serving" }), r.basisFix!)).ok).toBe(true);
  });
  it("proves nothing without a serving size, near 100 g, or when the ratio does not fit", () => {
    expect(validateNutritionPhysics(rows({ ...SERVING, energy: "480" }, { servingQty: null, servingUnit: null })).basisFix).toBeNull();
    expect(validateNutritionPhysics(rows({ ...BISCUIT, energy: "600" }, { servingQty: "90" })).basisFix).toBeNull();
    expect(validateNutritionPhysics(rows({ ...SERVING, energy: "300" })).basisFix).toBeNull();
  });
});

describe("per100Values", () => {
  it("prefers the printed per-100 column, converts kJ and grams of sodium, and keeps drinks per 100 ml", () => {
    expect(per100Values([...rows({ energy: "119" }, { basis: "per_serving" }), ...rows({ energy: "480" })]).values.energy_kcal).toBe(480);
    expect(per100Values([rec({ nutrientId: "energy", declaredValue: "418.4", declaredUnit: "kJ", basis: "per_100ml" }), rec({ nutrientId: "sodium", declaredValue: "0.02", declaredUnit: "g", basis: "per_100ml" })])).toEqual({ basis: "per_100ml", values: { energy_kcal: 100, sodium_mg: 20 } });
  });
  it("a value with no usable basis stays out instead of being guessed", () => {
    expect(per100Values(rows({ protein: "5" }, { basis: "per_serving", servingQty: null, servingUnit: null }))).toEqual({ basis: null, values: {} });
  });
});
