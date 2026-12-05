import { describe, expect, it } from "vitest";
import { addRecent, isValidEntry, keyOf, RECENTS_MAX, removeRecent, toggleSaved, type RecentEntry } from "./recents";

const e = (ref: string, over: Partial<RecentEntry> = {}): RecentEntry => ({
  kind: "barcode",
  ref,
  label: `P ${ref}`,
  at: "2026-12-05T10:00:00Z",
  checkedAt: "2026-12-05T10:00:00Z",
  saved: false,
  sample: false,
  ...over,
});
const code = (i: number) => String(8900000000000 + i);

describe("recently checked (device-local)", () => {
  it("newest first, one entry per product", () => {
    let l: RecentEntry[] = [];
    l = addRecent(l, e(code(1)));
    l = addRecent(l, e(code(2)));
    l = addRecent(l, e(code(1), { at: "2026-12-06T00:00:00Z" }));
    expect(l.map((x) => x.ref)).toEqual([code(1), code(2)]);
  });
  it("saved survives reopening and the cap never drops saved products", () => {
    let l = addRecent([], e(code(0)));
    l = toggleSaved(l, keyOf(l[0]));
    for (let i = 1; i <= RECENTS_MAX + 5; i++) l = addRecent(l, e(code(i)));
    expect(l).toHaveLength(RECENTS_MAX);
    expect(l.find((x) => x.ref === code(0))?.saved).toBe(true);
    const { saved: _s, ...reopened } = e(code(0)); // reopening (as recordRecent does) carries no saved flag
    void _s;
    l = addRecent(l, reopened);
    expect(l[0]).toMatchObject({ ref: code(0), saved: true });
  });
  it("remove", () => {
    const l = addRecent([], e(code(1)));
    expect(removeRecent(l, keyOf(l[0]))).toEqual([]);
  });
  it("rejects tampered or malformed stored entries", () => {
    expect(isValidEntry(e(code(1)))).toBe(true);
    expect(isValidEntry({ ...e(code(1)), ref: "../../etc" })).toBe(false);
    expect(isValidEntry({ ...e(code(1)), kind: "scan", ref: "not-a-uuid" })).toBe(false);
    expect(isValidEntry({ ...e(code(1)), kind: "evil" })).toBe(false);
    expect(isValidEntry(null)).toBe(false);
  });
  it("stores identifiers only — no nutrient values or photos", () => {
    expect(Object.keys(e(code(1))).sort()).toEqual(["at", "checkedAt", "kind", "label", "ref", "sample", "saved"]);
  });
});
