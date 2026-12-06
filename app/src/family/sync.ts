// Sync rules for family data (pure; used for device ↔ server once migration 0002 is approved, and for imports).
// - Members: per-field last-write-wins using fieldTimes; a field both sides changed differently is reported as a
//   conflict (shown to the user, never silently dropped).
// - Tombstones always win: a deleted member or entry is never restored by an older or offline edit.
// - Log entries are append-only with their own ids: two devices' additions merge and none is lost; editing an entry is
//   last-write-wins on that entry only.
// - Merging is idempotent (a replayed sync changes nothing).
import { MEMBER_FIELDS, type LogEntry, type Member, type MemberField } from "./model";

export type SyncStatus = "device_only" | "syncing" | "synced" | "failed";

export interface FieldConflict {
  memberId: string;
  field: MemberField;
  kept: unknown;
  replaced: unknown;
}

const later = (a: string | null | undefined, b: string | null | undefined) => ((a ?? "") >= (b ?? "") ? a : b);
const same = (x: unknown, y: unknown) => JSON.stringify(x) === JSON.stringify(y);

export function mergeMember(a: Member, b: Member, conflicts: FieldConflict[] = []): Member {
  if (a.id !== b.id) throw new Error("different members");
  if (a.deletedAt || b.deletedAt) {
    const tomb = a.deletedAt && (!b.deletedAt || a.deletedAt >= b.deletedAt) ? a : b;
    return { ...tomb, updatedAt: later(a.updatedAt, b.updatedAt)! };
  }
  const out: Member = { ...a, fieldTimes: { ...a.fieldTimes } };
  for (const f of MEMBER_FIELDS) {
    const ta = a.fieldTimes[f] ?? "";
    const tb = b.fieldTimes[f] ?? "";
    if (same(a[f], b[f])) {
      out.fieldTimes[f] = later(ta, tb) || undefined;
      continue;
    }
    const takeB = tb > ta;
    const winner = takeB ? b : a;
    const loser = takeB ? a : b;
    (out as unknown as Record<string, unknown>)[f] = winner[f];
    out.fieldTimes[f] = takeB ? tb : ta;
    if (ta && tb) conflicts.push({ memberId: a.id, field: f, kept: winner[f], replaced: loser[f] });
  }
  out.updatedAt = later(a.updatedAt, b.updatedAt)!;
  out.deviceId = a.updatedAt >= b.updatedAt ? a.deviceId : b.deviceId;
  return out;
}

export function mergeEntry(a: LogEntry, b: LogEntry): LogEntry {
  if (a.deletedAt || b.deletedAt) return a.deletedAt && (!b.deletedAt || a.deletedAt >= b.deletedAt) ? a : b;
  return a.updatedAt >= b.updatedAt ? a : b;
}

function mergeById<T extends { id: string }>(local: T[], remote: T[], merge: (a: T, b: T) => T): T[] {
  const m = new Map(local.map((x) => [x.id, x]));
  for (const r of remote) {
    const l = m.get(r.id);
    m.set(r.id, l ? merge(l, r) : r);
  }
  return [...m.values()];
}

export function mergeFamily(
  local: { members: Member[]; entries: LogEntry[] },
  remote: { members: Member[]; entries: LogEntry[] },
): { members: Member[]; entries: LogEntry[]; conflicts: FieldConflict[] } {
  const conflicts: FieldConflict[] = [];
  const members = mergeById(local.members, remote.members, (a, b) => mergeMember(a, b, conflicts));
  // Entries of a deleted member go with it (tombstoned), so they can't reappear either.
  const deleted = new Map(members.filter((x) => x.deletedAt).map((x) => [x.id, x.deletedAt!]));
  const entries = mergeById(local.entries, remote.entries, mergeEntry).map((e) =>
    deleted.has(e.memberId) && !e.deletedAt ? { ...e, deletedAt: deleted.get(e.memberId)! } : e,
  );
  return { members, entries, conflicts };
}
