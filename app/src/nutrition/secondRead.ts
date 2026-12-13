// T4 second read. Pure: decides which table rows to read again and merges the second read. A second read can only
// lower trust (→ "needs review", which the user must fix before confirming); it never confirms or changes a value.
import Decimal from "decimal.js";
import type { NutrientId, NutrientRecord } from "@/types/nutrition";
import type { SanityResult } from "./sanity";

/** Rows flagged by the T2 cross-checks or left as needs_review by mapping. Empty → no second call. */
export function secondReadTargets(records: NutrientRecord[], sanity: Pick<SanityResult, "findings">): NutrientId[] {
  const ids = new Set<NutrientId>(sanity.findings.flatMap((f) => f.nutrients));
  for (const r of records) if (r.extractionState === "needs_review") ids.add(r.nutrientId);
  return [...ids];
}

const same = (a: string | null, b: string | null) => (a === null || b === null ? a === b : new Decimal(a).equals(b));

/** The second read's row for `r`: same nutrient and basis, or the only row of that nutrient when `r` has no basis. */
function match(r: NutrientRecord, second: NutrientRecord[]): NutrientRecord | undefined {
  const rows = second.filter((s) => s.nutrientId === r.nutrientId);
  return rows.find((s) => s.basis === r.basis) ?? (r.basis === null && rows.length === 1 ? rows[0] : undefined);
}

export interface SecondReadMerge {
  nutrients: NutrientRecord[];
  /** Target rows both reads agree on. */
  agreed: NutrientId[];
  /** Target rows the reads disagree on, now marked for the user to verify. */
  disagreed: NutrientId[];
}

/** Compare only the target rows. `second` null = the second read could not read the table: every target disagrees. */
export function applySecondRead(first: NutrientRecord[], second: NutrientRecord[] | null, targets: NutrientId[]): SecondReadMerge {
  const want = new Set(targets);
  const agreed = new Set<NutrientId>();
  const disagreed = new Set<NutrientId>();
  const nutrients = first.map((r): NutrientRecord => {
    if (!want.has(r.nutrientId)) return r;
    const s = second ? match(r, second) : undefined;
    const ok = !!s && s.extractionState !== "not_readable" && same(r.declaredValue, s.declaredValue) && r.declaredUnit === s.declaredUnit;
    if (ok) {
      agreed.add(r.nutrientId);
      return r;
    }
    disagreed.add(r.nutrientId);
    // Keep the first value for the user to check against the packet; with no value, ask them to read it.
    return r.declaredValue !== null
      ? { ...r, extractionState: "needs_review" }
      : { ...r, extractionState: "not_readable", unavailableReason: "not_readable" };
  });
  for (const id of disagreed) agreed.delete(id); // one bad column makes the nutrient "disagreed"
  return { nutrients, agreed: [...agreed], disagreed: [...disagreed] };
}
