import { beforeEach, describe, expect, it } from "vitest";
import { _useBackend, addMember, addToToday, deleteAllFamily, deleteEntry, deleteMember, exportFamily, loadFamily, memoryBackend, undoDeleteEntry, updateEntryPortion, updateMember, type Backend } from "./store";
import { dayTotals } from "./totals";
import { rec } from "@/nutrition/testkit";
import type { MemberDraft } from "./store";

const draft = (name: string): MemberDraft => ({ name, ageBand: "adult", sex: "female", colour: 0, diet: "veg", allergens: [], healthNotes: [], references: [], consentAt: "2026-12-06T00:00:00Z", isSelf: false });
const records = [rec({ nutrientId: "sodium", declaredValue: "500", declaredUnit: "mg", basis: "per_100g" })];
let b: Backend;
beforeEach(() => {
  b = memoryBackend();
  _useBackend(b);
});

describe("family store (device-first)", () => {
  it("adds members and persists them", async () => {
    await addMember(draft("Amma"));
    const saved = await b.load();
    expect(saved?.members.map((m) => m.name)).toEqual(["Amma"]);
    expect(saved?.deviceId).toBeTruthy();
  });
  it("edits record per-field times", async () => {
    const m = await addMember(draft("Amma"));
    await updateMember(m.id, { diet: "jain" });
    const s = await b.load();
    expect(s!.members[0].diet).toBe("jain");
    expect(s!.members[0].fieldTimes.diet).toBeTruthy();
  });
  it("Add to today logs engine-computed amounts; editing the portion recomputes them", async () => {
    const m = await addMember(draft("Amma"));
    const e = await addToToday({ memberId: m.id, productLabel: "Chips", productRef: "off:1", sourceLabel: "OFF", portion: { kind: "quantity", value: "20", unit: "g" }, records, sample: false, day: "2026-12-06" });
    expect(e.amounts.sodium.value).toBe("0.1");
    await updateEntryPortion(e.id, { kind: "quantity", value: "40", unit: "g" });
    const s = await b.load();
    expect(dayTotals(s!.entries, m.id, "2026-12-06").sodium.value).toBe("0.2");
  });
  it("delete entry + undo", async () => {
    const m = await addMember(draft("Amma"));
    const e = await addToToday({ memberId: m.id, productLabel: "Chips", productRef: "off:1", sourceLabel: "OFF", portion: { kind: "quantity", value: "20", unit: "g" }, records, sample: false, day: "2026-12-06" });
    await deleteEntry(e.id);
    expect(dayTotals((await b.load())!.entries, m.id, "2026-12-06").sodium.entries).toBe(0);
    await undoDeleteEntry(e.id);
    expect(dayTotals((await b.load())!.entries, m.id, "2026-12-06").sodium.entries).toBe(1);
  });
  it("deleting a member removes only that member's data (tombstoned, content cleared)", async () => {
    const a = await addMember(draft("Amma"));
    const r = await addMember(draft("Ravi"));
    await addToToday({ memberId: a.id, productLabel: "Chips", productRef: "off:1", sourceLabel: "OFF", portion: { kind: "quantity", value: "20", unit: "g" }, records, sample: false });
    await addToToday({ memberId: r.id, productLabel: "Biscuit", productRef: "off:2", sourceLabel: "OFF", portion: { kind: "quantity", value: "20", unit: "g" }, records, sample: false });
    await deleteMember(a.id);
    const s = (await b.load())!;
    const amma = s.members.find((m) => m.id === a.id)!;
    expect([amma.deletedAt !== null, amma.name]).toEqual([true, ""]);
    expect(s.entries.filter((e) => !e.deletedAt).map((e) => e.memberId)).toEqual([r.id]);
    expect(JSON.parse(exportFamily()).members.map((m: { name: string }) => m.name)).toEqual(["Ravi"]);
  });
  it("delete all clears the device", async () => {
    await addMember(draft("Amma"));
    await deleteAllFamily();
    expect(await b.load()).toBeNull();
  });
  it("a failed save rolls back the optimistic update", async () => {
    await loadFamily();
    b.save = async () => {
      throw new Error("quota");
    };
    await expect(addMember(draft("X"))).rejects.toThrow();
    expect(JSON.parse(exportFamily()).members).toEqual([]);
  });
});
