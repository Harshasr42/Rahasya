// Golden cases TC-CALC-01..22, property and guard tests — doc 07 §3.
import { describe, expect, it } from "vitest";
import fc from "fast-check";
import Decimal from "decimal.js";
import { calculate, convertEnergy, percentOfTarget, piecesAllowed, type CalcOk } from "./engine";
import { formatBlocked, formatNutrient } from "./format";
import { applyCorrection, calculatedValue, printedValue } from "./provenance";
import { rec } from "./testkit";
import { t } from "@/lib/i18n";

const ok = (r: ReturnType<typeof calculate>) => {
  expect(r.blocked).toBe(false);
  return r as CalcOk;
};
const blocked = (r: ReturnType<typeof calculate>, reason: string) => {
  expect(r).toEqual({ blocked: true, reason, value: null });
};

describe("TC-CALC golden cases (doc 07 §3.1)", () => {
  it("TC-CALC-01 per_serving, 1.5 servings → 18 / 18.0 g", () => {
    const r = ok(calculate(rec(), { kind: "servings", count: "1.5" }));
    expect(r.value.toString()).toBe("18");
    expect(formatNutrient(r.value, "g")).toBe("18.0 g");
    expect(r.formulaId).toBe("F1.serving.count");
    expect(r.formulaVersion).toBe("F1");
  });
  it("TC-CALC-02 per_serving, 45 g → 18 / 18.0 g", () => {
    const r = ok(calculate(rec(), { kind: "quantity", value: "45", unit: "g" }));
    expect(r.value.toString()).toBe("18");
    expect(r.expression).toBe("12 × 45 ÷ 30");
    expect(formatNutrient(r.value, "g")).toBe("18.0 g");
  });
  it("TC-CALC-03 per_serving 30 g, 45 ml → unit mismatch", () => {
    const r = calculate(rec(), { kind: "quantity", value: "45", unit: "ml" });
    blocked(r, "unit_mismatch");
    expect(formatBlocked("unit_mismatch")).toBe("Can't calculate: unit mismatch");
  });
  it("TC-CALC-04 serving size unknown; quantity blocked, servings allowed", () => {
    const r0 = rec({ servingQty: null, servingUnit: null });
    blocked(calculate(r0, { kind: "quantity", value: "45", unit: "g" }), "serving_size_unknown");
    expect(formatBlocked("serving_size_unknown")).toBe("Can't calculate: serving size unknown");
    expect(ok(calculate(r0, { kind: "servings", count: "2" })).value.toString()).toBe("24");
  });
  it("TC-CALC-05 per_100g 24.5 g, 30 g → 7.35 / 7.4 g", () => {
    const r = ok(calculate(rec({ basis: "per_100g", declaredValue: "24.5" }), { kind: "quantity", value: "30", unit: "g" }));
    expect(r.value.toString()).toBe("7.35");
    expect(formatNutrient(r.value, "g")).toBe("7.4 g");
  });
  it("TC-CALC-06 per_100g, 30 ml → unit mismatch", () => {
    blocked(calculate(rec({ basis: "per_100g" }), { kind: "quantity", value: "30", unit: "ml" }), "unit_mismatch");
  });
  it("TC-CALC-07 per_100g 24.5 g, serving 30 g, 2 servings → 14.7", () => {
    const r = ok(calculate(rec({ basis: "per_100g", declaredValue: "24.5" }), { kind: "servings", count: "2" }));
    expect(r.value.toString()).toBe("14.7");
    expect(formatNutrient(r.value, "g")).toBe("14.7 g");
  });
  it("TC-CALC-08 per_100ml 10.6 g, 250 ml → 26.5", () => {
    const r = ok(
      calculate(rec({ basis: "per_100ml", declaredValue: "10.6", servingUnit: "ml" }), { kind: "quantity", value: "250", unit: "ml" }),
    );
    expect(r.value.toString()).toBe("26.5");
    expect(formatNutrient(r.value, "g")).toBe("26.5 g");
  });
  it("TC-CALC-09 per_100ml, 250 g → unit mismatch (no density)", () => {
    blocked(calculate(rec({ basis: "per_100ml" }), { kind: "quantity", value: "250", unit: "g" }), "unit_mismatch");
  });
  it("TC-CALC-10 per_pack 9 g, whole pack → 9 / 9.0 g", () => {
    const r = ok(calculate(rec({ basis: "per_pack", declaredValue: "9" }), { kind: "pack", fraction: "1" }));
    expect(r.value.toString()).toBe("9");
    expect(formatNutrient(r.value, "g")).toBe("9.0 g");
  });
  it("TC-CALC-11 per_pack 9 g, net 60 g, 20 g → 3 / 3.0 g", () => {
    const r = ok(
      calculate(rec({ basis: "per_pack", declaredValue: "9", netQty: "60", netUnit: "g" }), { kind: "quantity", value: "20", unit: "g" }),
    );
    expect(r.value.toString()).toBe("3");
    expect(formatNutrient(r.value, "g")).toBe("3.0 g");
  });
  it("TC-CALC-12 per_pack, net unknown, 20 g → pack size unknown; whole pack still allowed", () => {
    const r0 = rec({ basis: "per_pack", declaredValue: "9" });
    blocked(calculate(r0, { kind: "quantity", value: "20", unit: "g" }), "pack_size_unknown");
    blocked(calculate(r0, { kind: "pack", fraction: "0.5" }), "pack_size_unknown");
    expect(ok(calculate(r0, { kind: "pack", fraction: "1" })).value.toString()).toBe("9");
  });
  it("TC-CALC-13 per_100g sodium 420 mg, 35 g → 147 mg", () => {
    const r = ok(
      calculate(rec({ nutrientId: "sodium", basis: "per_100g", declaredValue: "420", declaredUnit: "mg" }), {
        kind: "quantity",
        value: "35",
        unit: "g",
      }),
    );
    expect(r.value.toString()).toBe("147");
    expect(formatNutrient(r.value, "mg")).toBe("147 mg");
  });
  it("TC-CALC-14 per_100g sodium 293 mg, 50 g → 146.5 / 147 mg (half-up)", () => {
    const r = ok(
      calculate(rec({ nutrientId: "sodium", basis: "per_100g", declaredValue: "293", declaredUnit: "mg" }), {
        kind: "quantity",
        value: "50",
        unit: "g",
      }),
    );
    expect(r.value.toString()).toBe("146.5");
    expect(formatNutrient(r.value, "mg")).toBe("147 mg");
  });
  it("TC-CALC-15 display boundaries", () => {
    expect(formatNutrient("2.25", "g")).toBe("2.3 g");
    expect(formatNutrient("2.35", "g")).toBe("2.4 g");
    expect(formatNutrient("0.05", "g")).toBe("0.1 g");
    expect(formatNutrient("0.049", "g")).toBe("<0.1 g");
    expect(formatNutrient("0", "g")).toBe("0 g");
    expect(formatNutrient("0.0999", "g")).toBe("0.1 g");
    expect(formatNutrient("49.5", "%")).toBe("50%");
  });
  it("TC-CALC-16 480 kcal only → 2008.32 kJ, displayed 2008 kJ converted", () => {
    const c = convertEnergy(new Decimal("480"), "kcal");
    expect(c.value.toString()).toBe("2008.32");
    expect(formatNutrient(c.value, c.unit)).toBe("2008 kJ");
    expect(c.converted).toBe(true);
    expect(printedValue(rec({ nutrientId: "energy", declaredValue: "480", declaredUnit: "kcal" })).display).toBe("480 kcal");
  });
  it("TC-CALC-17 2000 kJ only → 478.0114… kcal, displayed 478 kcal", () => {
    const c = convertEnergy(new Decimal("2000"), "kJ");
    expect(c.value.toString().startsWith("478.0114")).toBe(true);
    expect(formatNutrient(c.value, c.unit)).toBe("478 kcal");
  });
  it("TC-CALC-18 added sugars not declared → null, 'Not declared', never 0", () => {
    const r0 = rec({ nutrientId: "added_sugars", declaredValue: null, extractionState: "not_declared", unavailableReason: "not_declared" });
    blocked(calculate(r0, { kind: "servings", count: "1" }), "not_declared");
    const dv = calculatedValue(r0, { kind: "servings", count: "1" });
    expect(dv.display).toBe("Not declared");
    expect(dv.unrounded).toBeNull();
  });
  it("TC-CALC-19 negative value → needs review, blocked", () => {
    blocked(calculate(rec({ declaredValue: "-3", extractionState: "needs_review" }), { kind: "servings", count: "1" }), "needs_review");
    blocked(calculate(rec({ declaredValue: "-3" }), { kind: "servings", count: "1" }), "needs_review");
    expect(formatBlocked("needs_review")).toBe("Can't calculate: needs review");
  });
  it("TC-CALC-20 awaiting confirmation → blocked: not confirmed yet", () => {
    blocked(calculate(rec({ extractionState: "awaiting_confirmation" }), { kind: "servings", count: "1" }), "not_confirmed");
    expect(formatBlocked("not_confirmed")).toBe("Can't calculate: not confirmed yet");
  });
  it("TC-CALC-21 correction 12 → 10, 1.5 servings → 15.0 g, Corrected by user", () => {
    const fixed = applyCorrection(rec({ extractionState: "awaiting_confirmation", evidenceStatus: "extracted_from_package_photo" }), {
      declaredValue: "10",
      declaredUnit: "g",
      basis: "per_serving",
    });
    const dv = calculatedValue(fixed, { kind: "servings", count: "1.5" });
    expect(dv.unrounded?.toString()).toBe("15");
    expect(dv.display).toBe("15.0 g");
    expect(fixed.source).toBe("user_correction");
    expect(t(`state.${fixed.extractionState}`)).toBe("Corrected by user");
  });
  it("TC-CALC-22 two variants, 25 g vs 30 g servings, both compared at 30 g", () => {
    // Hand sheet: A 8 g per 25 g → 8 × 30 ÷ 25 = 9.6 g; B 10 g per 30 g → 10 × 30 ÷ 30 = 10 g.
    const a = ok(calculate(rec({ declaredValue: "8", servingQty: "25", variantId: "A" }), { kind: "quantity", value: "30", unit: "g" }));
    const b = ok(calculate(rec({ declaredValue: "10", servingQty: "30", variantId: "B" }), { kind: "quantity", value: "30", unit: "g" }));
    expect(a.value.toString()).toBe("9.6");
    expect(b.value.toString()).toBe("10");
    expect(formatNutrient(a.value, "g")).toBe("9.6 g");
    expect(formatNutrient(b.value, "g")).toBe("10.0 g");
  });
});

describe("Other engine rules (doc 03 §5)", () => {
  it("missing basis → basis unclear", () => {
    blocked(calculate(rec({ basis: null }), { kind: "servings", count: "1" }), "basis_unclear");
    expect(formatBlocked("basis_unclear")).toBe("Can't calculate: basis unclear");
  });
  it("not readable → blocked (TC-IQ-10)", () => {
    blocked(
      calculate(rec({ declaredValue: null, extractionState: "not_readable", unavailableReason: "not_readable" }), {
        kind: "servings",
        count: "1",
      }),
      "not_readable",
    );
  });
  it("pieces only with declared or measured data; never assumed (TC-FL-02)", () => {
    const r0 = rec();
    expect(piecesAllowed(r0)).toBe(false);
    blocked(calculate(r0, { kind: "pieces", count: "2" }), "piece_weight_unknown");
    const withPps = rec({ piecesPerServing: "3" });
    expect(piecesAllowed(withPps)).toBe(true);
    expect(ok(calculate(withPps, { kind: "pieces", count: "3" })).value.toString()).toBe("12");
    const measured = rec({ basis: "per_100g", declaredValue: "24.5", pieceWeight: { value: "10", unit: "g", origin: "measured_by_team" } });
    expect(ok(calculate(measured, { kind: "pieces", count: "3" })).value.toString()).toBe("7.35");
  });
  it("catalogue double-transcribed values are calculable without user confirmation", () => {
    const r0 = rec({ source: "catalogue_double_transcription", extractionState: "awaiting_confirmation", evidenceStatus: "double_transcribed" });
    expect(calculate(r0, { kind: "servings", count: "1" }).blocked).toBe(false);
  });
  it("% only against a user target with unit and time basis", () => {
    const amt = new Decimal("18");
    expect(percentOfTarget(amt, "g", null)).toBeNull();
    expect(percentOfTarget(amt, "g", { value: "25", unit: "g", timeBasis: "per_day", type: "fssai_label_reference_intake" })).toBeNull();
    expect(percentOfTarget(amt, "mg", { value: "25", unit: "g", timeBasis: "per_day", type: "user_target" })).toBeNull();
    const p = percentOfTarget(amt, "g", { value: "25", unit: "g", timeBasis: "per_day", type: "user_target" });
    expect(formatNutrient(p, "%")).toBe("72%");
  });
});

describe("Property tests (doc 07 §3.2)", () => {
  const val = fc.integer({ min: 0, max: 1_000_000 }).map((n) => new Decimal(n).div(100).toString());
  const qty = fc.integer({ min: 1, max: 100_000 }).map((n) => new Decimal(n).div(10).toString());
  const basis = fc.constantFrom("per_serving", "per_100g", "per_pack") as fc.Arbitrary<"per_serving" | "per_100g" | "per_pack">;

  it("linearity: calc(v, 2p) = 2 × calc(v, p) exactly", () => {
    fc.assert(
      fc.property(val, qty, basis, (v, q, b) => {
        const r0 = rec({ declaredValue: v, basis: b, netQty: "250", netUnit: "g" });
        const one = ok(calculate(r0, { kind: "quantity", value: q, unit: "g" }));
        const two = ok(calculate(r0, { kind: "quantity", value: new Decimal(q).times(2).toString(), unit: "g" }));
        // Exact for terminating decimals; repeating ones (÷30) agree to decimal.js precision (20 sig. digits).
        return two.value.minus(one.value.times(2)).abs().lte(two.value.abs().times("1e-18"));
      }),
    );
  });
  it("order independence: via servings = via grams", () => {
    fc.assert(
      fc.property(val, fc.integer({ min: 1, max: 40 }), (v, halfServings) => {
        const count = new Decimal(halfServings).div(2);
        for (const b of ["per_serving", "per_100g"] as const) {
          const r0 = rec({ declaredValue: v, basis: b });
          const a = ok(calculate(r0, { kind: "servings", count: count.toString() }));
          const g = ok(calculate(r0, { kind: "quantity", value: count.times(30).toString(), unit: "g" }));
          if (!a.value.eq(g.value)) return false;
        }
        return true;
      }),
    );
  });
  it("no negative output for non-negative input", () => {
    fc.assert(
      fc.property(val, qty, basis, (v, q, b) => {
        const r = calculate(rec({ declaredValue: v, basis: b, netQty: "100", netUnit: "g" }), { kind: "quantity", value: q, unit: "g" });
        return r.blocked || !r.value.isNegative();
      }),
    );
  });
});

describe("Guard tests (doc 07 §3.3)", () => {
  it("sodium is never displayed as salt", () => {
    const dv = printedValue(rec({ nutrientId: "sodium", printedName: "Sodium", declaredValue: "420", declaredUnit: "mg" }));
    expect(t(`nutrient.${dv.nutrientId}`)).toBe("Sodium");
    expect(dv.display).toBe("420 mg");
    expect(dv.nutrientId).not.toBe("salt");
  });
  it("total sugars are never displayed as added sugars", () => {
    const dv = calculatedValue(rec(), { kind: "servings", count: "1" });
    expect(dv.nutrientId).toBe("total_sugars");
    expect(t(`nutrient.${dv.nutrientId}`)).toBe("Total sugars");
  });
  it("missing values are never displayed as 0", () => {
    for (const reason of ["not_declared", "not_readable", "not_extracted", "not_applicable"] as const) {
      const s = formatNutrient(null, "g", reason);
      expect(s).not.toMatch(/\d/);
    }
  });
  it("energy is never recomputed from macronutrients; the printed value is preserved", () => {
    const e = rec({ nutrientId: "energy", printedName: "Energy", declaredValue: "480", declaredUnit: "kcal", basis: "per_100g" });
    expect(printedValue(e).display).toBe("480 kcal");
    const c = ok(calculate(e, { kind: "quantity", value: "100", unit: "g" }));
    expect(c.value.toString()).toBe("480");
    expect(Object.keys(c.inputs)).not.toContain("protein");
  });
});
