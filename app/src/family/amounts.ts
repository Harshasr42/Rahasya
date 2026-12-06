// Amounts of the tracked nutrients in one portion, via the deterministic engine (quickRows → familyLens → calculate).
// Units are normalised with Decimal only (mg/mcg → g, kJ → kcal). Sodium is never derived from salt. Missing → null.
import Decimal from "decimal.js";
import { quickRows } from "@/lib/productView";
import { KJ_PER_KCAL } from "@/nutrition/engine";
import type { NutrientRecord, Portion } from "@/types/nutrition";
import { TRACKED, type LoggedAmount, type TrackedNutrient } from "./model";

function toCanonical(value: string, unit: string | null, id: TrackedNutrient): string | null {
  const v = new Decimal(value);
  if (id === "energy") return unit === "kcal" ? v.toString() : unit === "kJ" ? v.div(KJ_PER_KCAL).toString() : null;
  if (unit === "g") return v.toString();
  if (unit === "mg") return v.div(1000).toString();
  if (unit === "mcg") return v.div(1_000_000).toString();
  return null;
}

export function amountsFor(records: NutrientRecord[], portion: Portion): Record<TrackedNutrient, LoggedAmount> {
  const rows = quickRows(records, portion);
  const out = {} as Record<TrackedNutrient, LoggedAmount>;
  for (const id of TRACKED) {
    const r = rows.find((x) => x.nutrientId === id);
    const value = r && r.kind === "calculated" && r.unrounded !== null ? toCanonical(r.unrounded, r.unit, id) : null;
    out[id] = { value, formula: value !== null ? (r?.provenance.expression ?? null) : null };
  }
  return out;
}
