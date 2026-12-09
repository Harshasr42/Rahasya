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

/** Live entries of one member (null = everyone) on one day, oldest first. */
export const entriesOn = (entries: LogEntry[], memberId: string | null, day: string) =>
  entries.filter((e) => !e.deletedAt && (memberId === null || e.memberId === memberId) && e.day === day).sort((a, b) => (a.eatenAt ?? a.updatedAt).localeCompare(b.eatenAt ?? b.updatedAt));

/** The one total every screen uses (Home, Family, Profile, Tracking). memberId null = everyone's intake together. */
export function dayTotals(entries: LogEntry[], memberId: string | null, day: string): Record<TrackedNutrient, DayTotal> {
  const mine = entriesOn(entries, memberId, day);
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

export interface TrendPoint {
  day: string;
  /** Decimal string, or null when nothing logged that day declares it. */
  value: string | null;
  /** Some of that day's items did not declare it: the value is "at least". */
  partial: boolean;
  entries: number;
}

/** One nutrient across several days, for the weekly and monthly history. Built from dayTotals, nothing else. */
export function trend(entries: LogEntry[], memberId: string | null, days: string[], id: TrackedNutrient): TrendPoint[] {
  return days.map((day) => {
    const x = dayTotals(entries, memberId, day)[id];
    return { day, value: x.value ?? x.knownPart, partial: x.value === null && x.knownPart !== null, entries: x.entries };
  });
}

/** Average over the days that have a COMPLETE total (days with nothing logged or missing values are not counted as 0). */
export function averageOfComplete(points: TrendPoint[]): { value: string; days: number } | null {
  const full = points.filter((p) => p.value !== null && !p.partial);
  if (!full.length) return null;
  const sum = full.reduce((a, p) => a.plus(p.value!), new Decimal(0));
  return { value: sum.div(full.length).toDecimalPlaces(4).toString(), days: full.length };
}
