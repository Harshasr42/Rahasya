import { describe, expect, it } from "vitest";
import { mergeFamily, mergeMember, type FieldConflict } from "./sync";
import type { LogEntry, Member } from "./model";

const base: Member = {
  id: "m1", updatedAt: "2026-12-06T09:00:00Z", deviceId: "A", deletedAt: null, name: "Amma", ageBand: "adult", sex: "female", colour: 0, diet: "veg",
  allergens: [], healthNotes: [], references: [], consentAt: "2026-12-06T09:00:00Z", isSelf: false, fieldTimes: { name: "2026-12-06T09:00:00Z" },
};
const entry = (id: string, over: Partial<LogEntry> = {}): LogEntry => ({
  id, updatedAt: "2026-12-06T10:00:00Z", deviceId: "A", deletedAt: null, memberId: "m1", day: "2026-12-06", productLabel: "Boost", productRef: "off:1",
  sourceLabel: "x", portion: { kind: "servings", count: "1" }, amounts: {} as LogEntry["amounts"], records: [], sample: false, ...over,
});

describe("family sync rules", () => {
  it("concurrent edits to different fields both survive", () => {
    const a = { ...base, diet: "jain" as const, updatedAt: "2026-12-06T10:00:00Z", fieldTimes: { ...base.fieldTimes, diet: "2026-12-06T10:00:00Z" } };
    const b = { ...base, allergens: ["peanut" as const], deviceId: "B", updatedAt: "2026-12-06T10:05:00Z", fieldTimes: { ...base.fieldTimes, allergens: "2026-12-06T10:05:00Z" } };
    const m = mergeMember(a, b);
    expect([m.diet, m.allergens]).toEqual(["jain", ["peanut"]]);
  });
  it("the same field edited on two devices: newer wins and the conflict is reported", () => {
    const a = { ...base, name: "Amma", fieldTimes: { name: "2026-12-06T10:00:00Z" } };
    const b = { ...base, name: "Mother", fieldTimes: { name: "2026-12-06T10:01:00Z" } };
    const c: FieldConflict[] = [];
    expect(mergeMember(a, b, c).name).toBe("Mother");
    expect(c).toEqual([{ memberId: "m1", field: "name", kept: "Mother", replaced: "Amma" }]);
  });
  it("a delete beats a later offline edit: the member is never restored", () => {
    const deleted = { ...base, deletedAt: "2026-12-06T10:00:00Z" };
    const offlineEdit = { ...base, name: "Amma (edited)", updatedAt: "2026-12-06T11:00:00Z", fieldTimes: { name: "2026-12-06T11:00:00Z" } };
    expect(mergeMember(offlineEdit, deleted).deletedAt).toBe("2026-12-06T10:00:00Z");
    expect(mergeMember(deleted, offlineEdit).deletedAt).toBe("2026-12-06T10:00:00Z");
  });
  it("two devices adding log entries offline: none is lost", () => {
    const r = mergeFamily({ members: [base], entries: [entry("e1")] }, { members: [base], entries: [entry("e2", { deviceId: "B" })] });
    expect(r.entries.map((e) => e.id).sort()).toEqual(["e1", "e2"]);
  });
  it("an edited entry: last write wins on that entry only; a deleted entry stays deleted", () => {
    const r = mergeFamily(
      { members: [base], entries: [entry("e1", { productLabel: "old" }), entry("e2", { deletedAt: "2026-12-06T12:00:00Z" })] },
      { members: [base], entries: [entry("e1", { productLabel: "new", updatedAt: "2026-12-06T11:00:00Z" }), entry("e2", { updatedAt: "2026-12-06T13:00:00Z" })] },
    );
    expect(r.entries.find((e) => e.id === "e1")!.productLabel).toBe("new");
    expect(r.entries.find((e) => e.id === "e2")!.deletedAt).toBe("2026-12-06T12:00:00Z");
  });
  it("deleting a member tombstones their entries too", () => {
    const r = mergeFamily({ members: [{ ...base, deletedAt: "2026-12-06T12:00:00Z" }], entries: [] }, { members: [base], entries: [entry("e1")] });
    expect(r.entries[0].deletedAt).toBe("2026-12-06T12:00:00Z");
  });
  it("replaying the same sync changes nothing (idempotent)", () => {
    const local = { members: [base], entries: [entry("e1")] };
    const remote = { members: [{ ...base, diet: "egg" as const, fieldTimes: { ...base.fieldTimes, diet: "2026-12-06T10:00:00Z" } }], entries: [entry("e2")] };
    const once = mergeFamily(local, remote);
    const twice = mergeFamily({ members: once.members, entries: once.entries }, remote);
    expect(JSON.stringify(twice.members)).toBe(JSON.stringify(once.members));
    expect(twice.entries.length).toBe(once.entries.length);
  });
});
