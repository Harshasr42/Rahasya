// Last-checked / freshness indicator (master prompt §7E). A date is shown only when a check really happened.
import { FRESHNESS_DAYS } from "./alternatives";

export type Freshness =
  | { status: "fresh"; checkedAt: string; ageDays: number }
  | { status: "stale"; checkedAt: string; ageDays: number }
  | { status: "not_checked" };

/** `checkedAt` must be the time of a real retrieval/verification; null/invalid → "not_checked", never a fresh date. */
export function freshnessOf(checkedAt: string | null | undefined, today: Date = new Date(), maxDays = FRESHNESS_DAYS): Freshness {
  if (!checkedAt) return { status: "not_checked" };
  const t = new Date(checkedAt).getTime();
  if (!Number.isFinite(t) || t > today.getTime() + 60_000) return { status: "not_checked" };
  const ageDays = Math.floor((today.getTime() - t) / 86_400_000);
  return { status: ageDays > maxDays ? "stale" : "fresh", checkedAt, ageDays };
}
