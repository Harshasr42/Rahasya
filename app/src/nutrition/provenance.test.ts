// TC-PROV-01..02 — doc 07 §3.4.
import { describe, expect, it } from "vitest";
import { applyCorrection, calculatedValue, confirmRecord, convertedEnergy, hasCompleteProvenance, printedValue } from "./provenance";
import { rec } from "./testkit";

describe("TC-PROV", () => {
  it("TC-PROV-01 every displayed value carries complete provenance; derived values carry formula + inputs", () => {
    const records = [
      rec(),
      rec({ nutrientId: "added_sugars", declaredValue: null, extractionState: "not_declared", unavailableReason: "not_declared" }),
      rec({ extractionState: "awaiting_confirmation" }),
      rec({ nutrientId: "energy", declaredValue: "480", declaredUnit: "kcal" }),
    ];
    for (const r of records) {
      expect(hasCompleteProvenance(printedValue(r))).toBe(true);
      const c = calculatedValue(r, { kind: "servings", count: "1.5" });
      expect(hasCompleteProvenance(c)).toBe(true);
      const conv = convertedEnergy(c);
      if (conv) expect(hasCompleteProvenance(conv)).toBe(true);
    }
    const c = calculatedValue(rec(), { kind: "quantity", value: "45", unit: "g" });
    expect(c.provenance).toMatchObject({ formulaId: "F1.serving.qty", formulaVersion: "F1", unrounded: "18", expression: "12 × 45 ÷ 30" });
    expect(c.provenance.inputs).toMatchObject({ value: "12", portion: "45 g", servingQty: "30 g" });
  });

  it("TC-PROV-02 a correction sets source user_correction, chip Corrected by user, keeps the original", () => {
    const orig = rec({ extractionState: "awaiting_confirmation", evidenceStatus: "extracted_from_package_photo" });
    const fixed = applyCorrection(orig, { declaredValue: "10", declaredUnit: "g", basis: "per_serving" });
    expect(fixed.source).toBe("user_correction");
    expect(fixed.extractionState).toBe("corrected_by_user");
    expect(fixed.originalExtracted).toEqual({ declaredValue: "12", declaredUnit: "g", basis: "per_serving" });
    const again = applyCorrection(fixed, { declaredValue: "11", declaredUnit: "g", basis: "per_serving" });
    expect(again.originalExtracted?.declaredValue).toBe("12");
  });

  it("confirm never upgrades a needs_review or missing row", () => {
    expect(confirmRecord(rec({ extractionState: "needs_review" })).extractionState).toBe("needs_review");
    const missing = rec({ declaredValue: null, extractionState: "not_readable", unavailableReason: "not_readable" });
    expect(confirmRecord(missing).extractionState).toBe("not_readable");
    expect(confirmRecord(rec({ extractionState: "awaiting_confirmation" })).extractionState).toBe("user_confirmed");
  });
});
