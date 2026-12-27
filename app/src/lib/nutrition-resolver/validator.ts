// Physics checks before a label or web result is shown unconfirmed or shared, and the per-100 view of the records. The
// checks themselves are the app's own (checkSanity, validateRecords: fibre, polyols and rounding included). Added here:
// one yes/no answer, and rows whose "per" is wrong. A fix only changes the "per" of a row, never a printed number.
import Decimal from "decimal.js";
import { per100 } from "@/nutrition/labelVerify";
import { checkSanity, valueOf, type LabelText, type SanityCode, type SanityFinding, type SanityState } from "@/nutrition/sanity";
import { validateRecords } from "@/nutrition/validate";
import type { Basis, NutrientId, NutrientRecord } from "@/types/nutrition";
import { FIELD_OF, type NutritionField } from "./schema";

/** Findings no real label can have, whatever the rounding. The rest (e.g. energy) may be the label's own mistake. */
const IMPOSSIBLE: readonly SanityCode[] = ["impossible_amount", "sugars_exceed_carbohydrate", "saturated_exceeds_fat", "trans_exceeds_fat", "added_exceeds_total_sugars"];

export interface BasisFix {
  nutrients: NutrientId[];
  from: Basis;
  to: Basis;
}
export interface PhysicsResult {
  /** Every check ran and passed: may be shown before the user confirms, and shared. */
  ok: boolean;
  /** Cannot be a real label: never shown as an answer, stored or shared. */
  impossible: boolean;
  state: SanityState;
  findings: SanityFinding[];
  /** The label's own numbers prove that these rows carry the wrong "per". */
  basisFix: BasisFix | null;
}

const badNumber = (r: NutrientRecord) => {
  if (r.declaredValue === null) return false;
  const v = valueOf(r);
  return !v || v.isNegative();
};

export function validateNutritionPhysics(records: NutrientRecord[], ingredients?: string | null, label: LabelText = {}): PhysicsResult {
  const invalid = records.some(badNumber);
  const sanity = checkSanity(records.filter((r) => !badNumber(r)), ingredients, label);
  const doubtful = records.some((r) => r.extractionState === "needs_review" || r.extractionState === "not_readable") || validateRecords(records).issues.length > 0;
  return {
    ok: !invalid && !doubtful && sanity.state === "consistent",
    impossible: invalid || sanity.findings.some((f) => IMPOSSIBLE.includes(f.code)),
    state: sanity.state,
    findings: sanity.findings,
    basisFix: invalid ? null : findBasisFix(records, ingredients),
  };
}

/** Two amounts whose ratio explains a mix-up: within 15 %, which covers label rounding on small servings. */
const near = (a: Decimal, b: Decimal) => a.div(b).gte("0.87") && a.div(b).lte("1.15");

function findBasisFix(records: NutrientRecord[], ingredients?: string | null): BasisFix | null {
  const ref = records.find((r) => r.servingQty && r.servingUnit);
  if (!ref) return null;
  const serving = new Decimal(ref.servingQty!);
  const hundred: Basis = ref.servingUnit === "g" ? "per_100g" : "per_100ml";
  const factor = new Decimal(100).div(serving);
  // Near 100 g the two readings are the same within rounding, so nothing can be proved.
  if (!serving.gt(0) || (factor.gt("0.67") && factor.lt("1.5"))) return null;
  const on = (basis: Basis) => records.filter((r) => r.basis === basis && r.declaredValue !== null);
  const get = (rows: NutrientRecord[], id: NutrientId) => {
    const r = rows.find((x) => x.nutrientId === id);
    return r ? valueOf(r) : null;
  };
  const candidate = (): BasisFix | null => {
    for (const from of [hundred, "per_serving"] as const) {
      const rows = on(from);
      const [e, p, c, f] = (["energy", "protein", "carbohydrate", "total_fat"] as const).map((id) => get(rows, id));
      if (!p || !c || !f) continue;
      const macros = p.plus(c).plus(f);
      if (from === "per_serving") {
        // More protein, carbohydrate and fat than the serving weighs: the row is really per 100.
        if (ref.servingUnit === "g" && !on(hundred).length && macros.gt(serving.mul("1.05")) && macros.lte(105)) return { nutrients: rows.map((r) => r.nutrientId), from, to: hundred };
        continue;
      }
      const est = p.mul(4).plus(c.mul(4)).plus(f.mul(9));
      if (!e || !e.gt(0) || !est.gt(0)) continue;
      const ratio = e.div(est);
      if (near(ratio, factor)) return { nutrients: rows.map((r) => r.nutrientId).filter((id) => id !== "energy"), from, to: "per_serving" };
      if (near(ratio, new Decimal(1).div(factor))) return { nutrients: ["energy"], from, to: "per_serving" };
    }
    return null;
  };
  const fix = candidate();
  if (!fix) return null;
  // The reading must make sense afterwards, or it is not a proof.
  return checkSanity(applyBasisFix(records, fix), ingredients).state === "suspicious" ? null : fix;
}

export function applyBasisFix(records: NutrientRecord[], fix: BasisFix): NutrientRecord[] {
  return records.map((r) => (r.basis === fix.from && fix.nutrients.includes(r.nutrientId) ? { ...r, basis: fix.to } : r));
}

/** Lowest and highest value of the estimated records (always per 100 g). */
export function per100Ranges(records: NutrientRecord[]): Partial<Record<NutritionField, { low: number; high: number }>> {
  return Object.fromEntries(records.flatMap((r) => (r.range && FIELD_OF[r.nutrientId] ? [[FIELD_OF[r.nutrientId]!, { low: Number(r.range.low), high: Number(r.range.high) }]] : [])));
}

/** The records per 100 g or 100 ml, in the payload's units. A value that cannot be put on that basis stays out. */
export function per100Values(records: NutrientRecord[]): { basis: "per_100g" | "per_100ml" | null; values: Partial<Record<NutritionField, number>> } {
  const found = new Map<NutritionField, { value: Decimal; qty: "g" | "ml" }>();
  // Rows printed per 100 come first, so a second (per serving) column never replaces them.
  const printed100 = (r: NutrientRecord) => Number(r.basis !== "per_100g" && r.basis !== "per_100ml");
  for (const r of [...records].sort((a, b) => printed100(a) - printed100(b))) {
    const field = FIELD_OF[r.nutrientId];
    if (!field || found.has(field) || r.declaredValue === null || badNumber(r)) continue;
    const v = per100(r);
    if ("value" in v) found.set(field, v);
  }
  if (!found.size) return { basis: null, values: {} };
  const grams = [...found.values()].filter((v) => v.qty === "g").length;
  const qty = grams * 2 >= found.size ? "g" : "ml";
  const values: Partial<Record<NutritionField, number>> = {};
  for (const [field, v] of found) if (v.qty === qty) values[field] = v.value.toDecimalPlaces(3).toNumber();
  return { basis: qty === "g" ? "per_100g" : "per_100ml", values };
}
