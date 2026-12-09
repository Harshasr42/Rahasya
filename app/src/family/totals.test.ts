import { describe, expect, it } from "vitest";
import { averageOfComplete, dayTotals, trend } from "./totals";
import { TRACKED, type LogEntry, type TrackedNutrient } from "./model";

function entry(id: string, amounts: Partial<Record<TrackedNutrient, string | null>>, over: Partial<LogEntry> = {}): LogEntry {
  const all = { energy: null, protein: null, total_sugars: null, added_sugars: null, saturated_fat: null, trans_fat: null, sodium: null, ...amounts };
  return {
    id,
    updatedAt: "2026-12-06T10:00:00Z",
    deviceId: "d1",
    deletedAt: null,
    memberId: "m1",
    day: "2026-12-06",
    productLabel: "x",
    productRef: "off:1",
    sourceLabel: "Open Food Facts",
    portion: { kind: "servings", count: "1" },
    amounts: Object.fromEntries(Object.entries(all).map(([k, v]) => [k, { value: v, formula: null }])) as LogEntry["amounts"],
    records: [],
    sample: false,
    ...over,
  };
}

describe("dayTotals", () => {
  it("sums exactly (Decimal) when every entry declares the nutrient", () => {
    const t = dayTotals([entry("a", { sodium: "0.1" }), entry("b", { sodium: "0.2" })], "m1", "2026-12-06");
    expect(t.sodium).toMatchObject({ value: "0.3", complete: true, entries: 2, missing: 0 });
  });
  it("one missing value → incomplete; the known part is kept separately, never as the total", () => {
    const t = dayTotals([entry("a", { total_sugars: "5" }), entry("b", { total_sugars: null })], "m1", "2026-12-06");
    expect(t.total_sugars).toMatchObject({ value: null, complete: false, missing: 1, knownPart: "5" });
  });
  it("ignores deleted entries, other members and other days", () => {
    const t = dayTotals(
      [entry("a", { sodium: "1" }), entry("b", { sodium: "1" }, { deletedAt: "2026-12-06T11:00:00Z" }), entry("c", { sodium: "1" }, { memberId: "m2" }), entry("d", { sodium: "1" }, { day: "2026-12-05" })],
      "m1",
      "2026-12-06",
    );
    expect(t.sodium.value).toBe("1");
  });
  it("no entries → zero entries, not a 0 total", () => {
    expect(dayTotals([], "m1", "2026-12-06").sodium).toMatchObject({ value: null, entries: 0, complete: false });
  });
});

describe("history across days and members", () => {
  const entry = (id: string, memberId: string, day: string, sodium: string | null) =>
    ({ id, memberId, day, deletedAt: null, updatedAt: day, amounts: Object.fromEntries(TRACKED.map((n) => [n, { value: n === "sodium" ? sodium : "1", formula: null }])) }) as unknown as LogEntry;
  const rows = [entry("a", "m1", "2026-12-01", "0.5"), entry("b", "m2", "2026-12-01", "0.25"), entry("c", "m1", "2026-12-02", null), entry("d", "m1", "2026-12-02", "0"), entry("e", "m1", "2026-12-03", "1")];

  it("sums everyone when no member is chosen", () => {
    expect(dayTotals(rows, null, "2026-12-01").sodium.value).toBe("0.75");
  });
  it("marks a day with a missing value partial and never counts empty days as zero", () => {
    const points = trend(rows, "m1", ["2026-12-01", "2026-12-02", "2026-12-03", "2026-12-04"], "sodium");
    expect(points.map((p) => [p.value, p.partial])).toEqual([["0.5", false], ["0", true], ["1", false], [null, false]]);
    expect(averageOfComplete(points)).toEqual({ value: "0.75", days: 2 });
  });
});
