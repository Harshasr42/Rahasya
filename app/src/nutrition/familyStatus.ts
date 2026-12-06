// Family Lens status: progress against the member's OWN reference — never food quality or medical risk.
// - upper_limit / personal_limit: ok < 50 % ≤ caution ≤ 100 % < over   (green / amber / red, always with icon + words)
// - recommended_intake: progress; at or above 100 % it is "reached", never "exceeded" or red
// - estimated_requirement: neutral progress, shown with "≈"
// - a nutrient missing from any of the day's entries → "incomplete": never coloured from partial data
import Decimal from "decimal.js";
import type { ResolvedReference } from "./references";

export type FamilyStatus = "ok" | "caution" | "over" | "progress" | "reached" | "neutral" | "incomplete" | "no_reference" | "none_logged";

export interface StatusResult {
  status: FamilyStatus;
  /** Percent of the reference, 1 decimal, as text; null when it can't be computed. */
  percent: string | null;
  /** 0–1 fill for the bar (capped at 1). */
  fill: number;
}

export function familyStatus(total: { value: string | null; complete: boolean; entries: number }, ref: ResolvedReference | null): StatusResult {
  if (!ref) return { status: "no_reference", percent: null, fill: 0 };
  if (total.entries === 0) return { status: "none_logged", percent: "0.0", fill: 0 };
  if (!total.complete || total.value === null) return { status: "incomplete", percent: null, fill: 0 };
  const refV = new Decimal(ref.value);
  if (refV.lte(0)) return { status: "no_reference", percent: null, fill: 0 };
  const pct = new Decimal(total.value).div(refV).mul(100);
  const percent = pct.toDecimalPlaces(1, Decimal.ROUND_HALF_UP).toFixed(1);
  const fill = Math.min(1, pct.div(100).toNumber());
  switch (ref.type) {
    case "upper_limit":
    case "personal_limit":
      // Thresholds on the unrounded value: 49.96 % is still "ok" even though it prints as 50.0 %.
      return { status: pct.lt(50) ? "ok" : pct.lte(100) ? "caution" : "over", percent, fill };
    case "recommended_intake":
      return { status: pct.gte(100) ? "reached" : "progress", percent, fill };
    case "estimated_requirement":
      return { status: "neutral", percent, fill };
  }
}
