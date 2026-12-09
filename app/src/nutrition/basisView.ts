// Review Nutrition Details (Stitch "Reference basis"): a label value shown per 100 g/ml or per serving.
// Display only — records keep the printed value and basis. A value that cannot be shown on the asked basis
// (missing, no serving size, per pack, mismatched dimension) is null: it is shown as unavailable, never as 0.
import Decimal from "decimal.js";
import type { DeclaredUnit, NutrientRecord } from "@/types/nutrition";

export type ViewBasis = "per_100" | "per_serving";

/** Stitch rounding for a converted value: whole kcal / kJ / mg / mcg, one decimal otherwise ("12.0" → "12"). */
export function roundForView(v: Decimal, unit: DeclaredUnit | null): string {
  const whole = unit === "kcal" || unit === "kJ" || unit === "mg" || unit === "mcg";
  return v.toDecimalPlaces(whole ? 0 : 1, Decimal.ROUND_HALF_UP).toString();
}

export function basisValue(r: Pick<NutrientRecord, "declaredValue" | "declaredUnit" | "basis" | "servingQty" | "servingUnit">, view: ViewBasis): string | null {
  if (r.declaredValue === null || r.basis === null || r.basis === "per_pack") return null;
  const hundred = r.basis === "per_100g" || r.basis === "per_100ml";
  if (view === "per_100" ? hundred : r.basis === "per_serving") return r.declaredValue; // as printed, unrounded
  const q = r.servingQty && /^\d+(\.\d+)?$/.test(r.servingQty) ? new Decimal(r.servingQty) : null;
  if (!q || q.lte(0)) return null;
  // Same dimension only: per 100 g ↔ a serving in g, per 100 ml ↔ a serving in ml.
  const want = r.basis === "per_100ml" ? "ml" : r.basis === "per_100g" ? "g" : r.servingUnit;
  if (r.servingUnit !== want || (want !== "g" && want !== "ml")) return null;
  const v = new Decimal(r.declaredValue);
  return roundForView(view === "per_serving" ? v.mul(q).div(100) : v.mul(100).div(q), r.declaredUnit);
}

/** "g" or "ml": what "per 100" means for these records (the first declared per-100 or serving unit). */
export function hundredUnit(rs: Pick<NutrientRecord, "basis" | "servingUnit">[]): "g" | "ml" {
  return rs.some((r) => r.basis === "per_100ml") || (!rs.some((r) => r.basis === "per_100g") && rs.some((r) => r.servingUnit === "ml")) ? "ml" : "g";
}
