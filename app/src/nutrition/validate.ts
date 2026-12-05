// Validation rules — doc 03 §6 (T-12). Produces states only; never auto-confirms, never auto-corrects.
import Decimal from "decimal.js";
import type { DeclaredUnit, NutrientId, NutrientRecord } from "@/types/nutrition";

/** Allowed declared units per nutrient. Anything else → needs_review. */
export const UNIT_WHITELIST: Record<NutrientId, readonly DeclaredUnit[]> = {
  energy: ["kcal", "kJ"],
  protein: ["g"],
  carbohydrate: ["g"],
  total_sugars: ["g"],
  added_sugars: ["g"],
  total_fat: ["g"],
  saturated_fat: ["g"],
  trans_fat: ["g"],
  sodium: ["mg", "g"],
  salt: ["g"],
  fibre: ["g"],
  cholesterol: ["mg"],
};

const PARENT_OF: Partial<Record<NutrientId, NutrientId>> = {
  saturated_fat: "total_fat",
  trans_fat: "total_fat",
  added_sugars: "total_sugars",
  total_sugars: "carbohydrate",
};

const MACRO_MASS: NutrientId[] = ["protein", "carbohydrate", "total_fat", "fibre"];
const TOTAL_TOLERANCE_G = new Decimal(2);

/** Normalise to grams for comparisons (mass units only). */
export function toGrams(value: string, unit: DeclaredUnit | null): Decimal | null {
  const v = new Decimal(value);
  if (unit === "g") return v;
  if (unit === "mg") return v.div(1000);
  if (unit === "mcg") return v.div(1_000_000);
  return null;
}

const flag = (r: NutrientRecord): NutrientRecord =>
  r.extractionState === "awaiting_confirmation" || r.extractionState === "user_confirmed"
    ? { ...r, extractionState: "needs_review", evidenceStatus: "extracted_from_package_photo" }
    : r;

function lastDecimalStep(s: string): Decimal {
  const dot = s.indexOf(".");
  return new Decimal(10).pow(dot < 0 ? 0 : -(s.length - dot - 1));
}

export interface ValidationResult {
  records: NutrientRecord[];
  /** Per-serving vs per-100 g disagreement: the user must pick a column (TC-EX-04). */
  columnConflict: boolean;
  issues: { nutrientId: NutrientId; rule: string }[];
}

/** Apply every doc 03 §6 rule. Rows with values that fail become needs_review. */
export function validateRecords(input: NutrientRecord[]): ValidationResult {
  const issues: ValidationResult["issues"] = [];
  let records = input.map((r) => {
    if (r.declaredValue === null) return r;
    let bad: string | null = null;
    if (!r.declaredUnit || !UNIT_WHITELIST[r.nutrientId].includes(r.declaredUnit)) bad = "unit";
    else if (r.basis === null) bad = "basis";
    else if (new Decimal(r.declaredValue).isNegative()) bad = "negative";
    if (bad) {
      issues.push({ nutrientId: r.nutrientId, rule: bad });
      return flag(r);
    }
    return r;
  });

  // Sub-components vs parents on the same basis (after unit normalisation).
  const byKey = new Map<string, NutrientRecord>();
  for (const r of records) if (r.declaredValue !== null && r.basis) byKey.set(`${r.nutrientId}|${r.basis}`, r);
  records = records.map((r) => {
    const parentId = PARENT_OF[r.nutrientId];
    if (!parentId || r.declaredValue === null || !r.basis) return r;
    const parent = byKey.get(`${parentId}|${r.basis}`);
    if (!parent || parent.declaredValue === null) return r;
    const a = toGrams(r.declaredValue, r.declaredUnit);
    const b = toGrams(parent.declaredValue, parent.declaredUnit);
    if (a && b && a.gt(b)) {
      issues.push({ nutrientId: r.nutrientId, rule: `exceeds_${parentId}` });
      return flag(r);
    }
    return r;
  });

  // Totals: sum of macro masses must not exceed the basis mass (per 100 g ≤ 100 g + 2 g).
  for (const basis of ["per_100g", "per_serving"] as const) {
    const limit =
      basis === "per_100g"
        ? new Decimal(100)
        : (() => {
            const s = records.find((r) => r.basis === "per_serving" && r.servingUnit === "g" && r.servingQty);
            return s ? new Decimal(s.servingQty as string) : null;
          })();
    if (!limit) continue;
    let sum = new Decimal(0);
    const members = records.filter((r) => r.basis === basis && MACRO_MASS.includes(r.nutrientId) && r.declaredValue !== null);
    for (const r of members) sum = sum.plus(toGrams(r.declaredValue as string, r.declaredUnit) ?? 0);
    if (members.length && sum.gt(limit.plus(TOTAL_TOLERANCE_G))) {
      for (const m of members) issues.push({ nutrientId: m.nutrientId, rule: "macro_total" });
      records = records.map((r) => (members.includes(r) ? flag(r) : r));
    }
  }

  // Per-serving vs per-100 g columns disagreeing beyond rounding.
  let columnConflict = false;
  for (const s of records.filter((r) => r.basis === "per_serving" && r.declaredValue !== null)) {
    const h = records.find((r) => r.nutrientId === s.nutrientId && r.basis === "per_100g" && r.declaredValue !== null);
    if (!h || !s.servingQty || s.servingUnit !== "g" || h.declaredUnit !== s.declaredUnit) continue;
    const expected = new Decimal(h.declaredValue as string).times(s.servingQty).div(100);
    const tol = Decimal.max(lastDecimalStep(s.declaredValue as string), expected.abs().times("0.05"));
    if (expected.minus(s.declaredValue as string).abs().gt(tol)) {
      columnConflict = true;
      issues.push({ nutrientId: s.nutrientId, rule: "column_conflict" });
      records = records.map((r) => (r === s || r === h ? flag(r) : r));
    }
  }

  return { records, columnConflict, issues };
}

/** The user picks which column to keep (TC-EX-04); the other column's rows are dropped. */
export function pickColumn(records: NutrientRecord[], keep: "per_serving" | "per_100g"): NutrientRecord[] {
  const drop = keep === "per_serving" ? "per_100g" : "per_serving";
  const hasBoth = (id: NutrientId) => records.some((r) => r.nutrientId === id && r.basis === keep);
  const kept = records
    .filter((r) => !(r.basis === drop && hasBoth(r.nutrientId)))
    .map((r): NutrientRecord => (r.extractionState === "needs_review" ? { ...r, extractionState: "awaiting_confirmation" } : r));
  // Re-run every rule so rows flagged for other reasons stay flagged.
  return validateRecords(kept).records;
}
