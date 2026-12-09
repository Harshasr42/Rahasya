import { describe, expect, it } from "vitest";
import { observations, weekStrip } from "./observations";
import type { LogEntry, Member } from "./model";

const m: Member = { id: "m1", updatedAt: "", deviceId: "d", deletedAt: null, name: "Amma", ageBand: "adult", sex: "female", colour: 0, diet: "veg", allergens: [], healthNotes: [], references: [], consentAt: "x", isSelf: true, fieldTimes: {} };
const e = (id: string, day: string, sodium: string | null): LogEntry => ({
  id, updatedAt: "", deviceId: "d", deletedAt: null, memberId: "m1", day, productLabel: "p", productRef: "r", sourceLabel: "s", portion: { kind: "servings", count: "1" },
  amounts: { energy: { value: null, formula: null }, protein: { value: null, formula: null }, total_sugars: { value: null, formula: null }, added_sugars: { value: null, formula: null }, saturated_fat: { value: null, formula: null }, trans_fat: { value: null, formula: null }, sodium: { value: sodium, formula: null }, fibre: { value: null, formula: null } },
  records: [], sample: false,
});
const days = ["2026-12-01", "2026-12-02", "2026-12-03"];

describe("observations (counts only)", () => {
  it("nothing logged", () => expect(observations(m, [], days)).toEqual([{ key: "fam.obs.nothing", vars: {} }]));
  it("counts days over the WHO sodium limit and incomplete days, never colouring incomplete ones", () => {
    const entries = [e("a", "2026-12-01", "2.5"), e("b", "2026-12-02", "0.5"), e("c", "2026-12-03", null)];
    expect(weekStrip(m, entries, days).find((r) => r.nutrientId === "sodium")!.cells.map((c) => c.status)).toEqual(["over", "ok", "incomplete"]);
    const o = observations(m, entries, days);
    expect(o).toContainEqual({ key: "fam.obs.logged", vars: { n: 3, total: 3 } });
    expect(o).toContainEqual({ key: "fam.obs.over", vars: { nutrient: "sodium", n: 1 } });
    expect(o).toContainEqual({ key: "fam.obs.incomplete", vars: { nutrient: "sodium", n: 1 } });
  });
});
