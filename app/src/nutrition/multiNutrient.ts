// Multi-nutrient comparison on ONE normalised basis (same portion, same unit). Missing is UNKNOWN, never zero.
import Decimal from "decimal.js";
import type { NutrientId } from "@/types/nutrition";
import { COMPARE_CONFIG as C } from "./compareConfig";

export type NutrientState = "IMPROVED" | "WORSENED" | "SIMILAR" | "UNKNOWN" | "NOT_APPLICABLE";
/** Value per the shared portion in the engine's units (g, kcal); null = not declared / not calculable. */
export type Profile = Partial<Record<NutrientId, Decimal | null>>;

export interface NutrientRow {
  nutrientId: NutrientId;
  state: NutrientState;
  original: Decimal | null;
  alternative: Decimal | null;
  /** (alt − orig) / orig as a fraction; null when not computable (e.g. orig = 0 or unknown). */
  change: number | null;
  limit: boolean;
  /** A limit nutrient that got worse by at least significantRel (or from 0 to a visible amount). */
  significant: boolean;
}

export function compareNutrient(id: NutrientId, orig: Decimal | null | undefined, alt: Decimal | null | undefined): NutrientRow {
  const limit = C.limitNutrients.includes(id);
  const row = (state: NutrientState, change: number | null = null, significant = false): NutrientRow => ({ nutrientId: id, state, original: orig ?? null, alternative: alt ?? null, change, limit, significant });
  const dir = C.direction[id];
  if (!dir) return row("NOT_APPLICABLE");
  if (orig == null || alt == null) return row("UNKNOWN");
  const diff = alt.minus(orig);
  const floor = new Decimal(C.similarAbs[id] ?? C.similarAbs.default);
  const band = Decimal.max(floor, Decimal.max(orig.abs(), alt.abs()).times(C.similarRel));
  const change = orig.isZero() ? null : diff.div(orig).toNumber();
  if (diff.abs().lte(band)) return row("SIMILAR", change);
  const better = dir === "lower" ? diff.isNegative() : diff.isPositive();
  const worse = !better;
  const significant = worse && limit && (change === null || Math.abs(change) >= C.significantRel);
  return row(better ? "IMPROVED" : "WORSENED", change, significant);
}

export interface Evaluation {
  rows: NutrientRow[];
  improved: NutrientRow[];
  worsened: NutrientRow[];
  similar: NutrientRow[];
  unknown: NutrientRow[];
  /** Transparent, configurable score: weighted improvements minus weighted worsenings (limit nutrients count double). */
  score: number;
}

export function evaluateProfiles(orig: Profile, alt: Profile): Evaluation {
  const ids = [...new Set([...Object.keys(orig), ...Object.keys(alt)])] as NutrientId[];
  const rows = ids.map((id) => compareNutrient(id, orig[id], alt[id])).filter((r) => r.state !== "NOT_APPLICABLE");
  let score = 0;
  for (const r of rows) {
    const w = C.weights[r.nutrientId] ?? 1;
    const mag = Math.min(Math.abs(r.change ?? 1), 1);
    if (r.state === "IMPROVED") score += w * mag;
    if (r.state === "WORSENED") score -= w * mag * (r.limit ? 2 : 1);
  }
  const by = (s: NutrientState) => rows.filter((r) => r.state === s);
  return { rows, improved: by("IMPROVED"), worsened: by("WORSENED"), similar: by("SIMILAR"), unknown: by("UNKNOWN"), score: Math.round(score * 100) / 100 };
}
