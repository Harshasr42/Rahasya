// TC-FL-01, TC-FL-03 — doc 07 §3.5.
import { describe, expect, it } from "vitest";
import { familyLens } from "./familyLens";
import { hasCompleteProvenance } from "./provenance";
import { rec } from "./testkit";

const records = [
  rec({ nutrientId: "total_sugars", declaredValue: "12", basis: "per_serving" }),
  rec({ nutrientId: "sodium", declaredValue: "150", declaredUnit: "mg", basis: "per_serving" }),
  rec({ nutrientId: "added_sugars", declaredValue: null, extractionState: "not_declared", unavailableReason: "not_declared" }),
  rec({ nutrientId: "energy", declaredValue: "140", declaredUnit: "kcal", basis: "per_serving" }),
];
const m = (profileId: string, count: string, targets = [] as Parameters<typeof familyLens>[1][number]["targets"]) => ({
  profileId,
  displayName: profileId,
  isIllustrative: true,
  portion: { kind: "servings" as const, count },
  targets,
});

describe("Family Lens", () => {
  it("TC-FL-01 three people with different portions → independently correct grams (hand sheet)", () => {
    // Hand sheet: sugars 12 g/serving × {1, 0.5, 1.5} = 12, 6, 18 g; sodium 150 mg × … = 150, 75, 225 mg.
    const [a, b, c] = familyLens(records, [m("Appa", "1"), m("Amma", "0.5"), m("Ravi", "1.5")]);
    const get = (r: typeof a, id: string) => r.rows.find((x) => x.nutrientId === id)!;
    expect([a, b, c].map((x) => get(x, "total_sugars").display)).toEqual(["12.0 g", "6.0 g", "18.0 g"]);
    expect([a, b, c].map((x) => get(x, "sodium").display)).toEqual(["150 mg", "75 mg", "225 mg"]);
    expect(get(a, "added_sugars").display).toBe("Not declared");
    expect(get(c, "energy").converted?.display).toBe("879 kJ"); // 210 × 4.184 = 878.64
  });
  it("every displayed row has complete provenance", () => {
    for (const member of familyLens(records, [m("Appa", "2")]))
      for (const row of member.rows) {
        const p = row.provenance;
        expect(p.source && p.evidenceStatus && p.extractionState && p.productId && p.variantId && p.capturedAt).toBeTruthy();
        if (row.kind === "calculated") expect(p.formulaId && p.formulaVersion && p.unrounded && p.inputs).toBeTruthy();
        else expect(p.unavailableReason).toBeTruthy();
      }
    expect(hasCompleteProvenance).toBeTypeOf("function");
  });
  it("TC-FL-03 % appears only with the person's own target (unit + time basis)", () => {
    const [withT, without] = familyLens(records, [
      m("Amma", "1", [{ nutrientId: "total_sugars", value: "25", unit: "g", timeBasis: "per_day", origin: "user_target" }]),
      m("Appa", "1"),
    ]);
    expect(withT.rows.find((r) => r.nutrientId === "total_sugars")?.percentOfTarget).toBe("48%");
    expect(without.rows.every((r) => r.percentOfTarget === null)).toBe(true);
    const [fssai] = familyLens(records, [
      m("X", "1", [{ nutrientId: "total_sugars", value: "50", unit: "g", timeBasis: "per_day", origin: "fssai_label_reference_intake" }]),
    ]);
    expect(fssai.rows.every((r) => r.percentOfTarget === null)).toBe(true);
  });
});
