// Daily totals per member, from logged entries. Pure. A nutrient missing from any entry makes that nutrient's day
// incomplete (the known part is shown as "at least", never as the total; missing is never 0).
import Decimal from "decimal.js";
import { TRACKED, type LogEntry, type TrackedNutrient } from "./model";

export interface DayTotal {
  value: string | null;
  complete: boolean;
  entries: number;
  /** Entries that did not declare this nutrient. */
  missing: number;
  /** Sum of the entries that did declare it (for "at least …"), or null if none did. */
  knownPart: string | null;
}

export function dayTotals(entries: LogEntry[], memberId: string, day: string): Record<TrackedNutrient, DayTotal> {
  const mine = entries.filter((e) => !e.deletedAt && e.memberId === memberId && e.day === day);
  const out = {} as Record<TrackedNutrient, DayTotal>;
  for (const id of TRACKED) {
    let sum = new Decimal(0);
    let known = 0;
    let missing = 0;
    for (const e of mine) {
      const a = e.amounts[id];
      if (a && a.value !== null) {
        sum = sum.plus(a.value);
        known++;
      } else missing++;
    }
    const complete = mine.length > 0 && missing === 0;
    out[id] = {
      value: complete ? sum.toString() : null,
      complete,
      entries: mine.length,
      missing,
      knownPart: known ? sum.toString() : null,
    };
  }
  return out;
}
