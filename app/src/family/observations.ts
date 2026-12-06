// Plain observations for one member over the last 7 days. Deterministic, built only from counts — no advice, no
// judgement of foods. Each observation is a message key plus the numbers it prints.
import { familyStatus } from "@/nutrition/familyStatus";
import { resolveReference } from "@/nutrition/references";
import { TRACKED, type LogEntry, type Member } from "./model";
import { dayTotals } from "./totals";

export interface Observation {
  key: string;
  vars: Record<string, string | number>;
}

export interface DayCell {
  day: string;
  status: ReturnType<typeof familyStatus>["status"];
}

/** Per tracked nutrient that has a reference: the status of each of the given days. */
export function weekStrip(m: Member, entries: LogEntry[], days: string[]) {
  return TRACKED.flatMap((id) => {
    const ref = resolveReference(m, id);
    if (!ref) return [];
    return [{ nutrientId: id, cells: days.map((day) => ({ day, status: familyStatus(dayTotals(entries, m.id, day)[id], ref).status })) }];
  });
}

export function observations(m: Member, entries: LogEntry[], days: string[]): Observation[] {
  const out: Observation[] = [];
  const logged = days.filter((d) => entries.some((e) => !e.deletedAt && e.memberId === m.id && e.day === d)).length;
  if (logged === 0) return [{ key: "fam.obs.nothing", vars: {} }];
  out.push({ key: "fam.obs.logged", vars: { n: logged, total: days.length } });
  for (const row of weekStrip(m, entries, days)) {
    const over = row.cells.filter((c) => c.status === "over").length;
    const incomplete = row.cells.filter((c) => c.status === "incomplete").length;
    if (over) out.push({ key: "fam.obs.over", vars: { nutrient: row.nutrientId, n: over } });
    if (incomplete) out.push({ key: "fam.obs.incomplete", vars: { nutrient: row.nutrientId, n: incomplete } });
  }
  const noRef = TRACKED.filter((id) => !resolveReference(m, id) && (id === "sodium" || id === "added_sugars"));
  if (noRef.length) out.push({ key: "fam.obs.noRef", vars: { list: noRef.join(",") } });
  return out;
}
