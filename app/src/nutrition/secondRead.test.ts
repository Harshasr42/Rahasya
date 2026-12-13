import { describe, expect, it } from "vitest";
import type { NutrientRecord } from "@/types/nutrition";
import { applySecondRead, secondReadTargets } from "./secondRead";

const rec = (o: Partial<NutrientRecord>): NutrientRecord =>
  ({ nutrientId: "sodium", declaredValue: "400", declaredUnit: "mg", basis: "per_100g", extractionState: "awaiting_confirmation", unavailableReason: null, ...o }) as NutrientRecord;
const finding = (...nutrients: NutrientRecord["nutrientId"][]) => ({ code: "salt_sodium_disagree" as const, nutrients, detail: {} });

describe("secondReadTargets", () => {
  it("is empty for a clean read, so no second call is made", () => {
    expect(secondReadTargets([rec({})], { findings: [] })).toEqual([]);
  });
  it("takes the rows behind T2 findings and the needs_review rows, once each", () => {
    const rows = [rec({}), rec({ nutrientId: "protein", extractionState: "needs_review" }), rec({ nutrientId: "total_fat" })];
    expect(secondReadTargets(rows, { findings: [finding("sodium", "salt"), finding("sodium")] }).sort()).toEqual(["protein", "salt", "sodium"]);
  });
  it("ignores findings with no table rows (statement checks)", () => {
    expect(secondReadTargets([rec({})], { findings: [{ code: "veg_mark_conflict", nutrients: [], detail: {} }] })).toEqual([]);
  });
});

describe("applySecondRead", () => {
  it("agreement keeps the row exactly as read (never upgraded to confirmed)", () => {
    const first = [rec({ declaredValue: "12.5" })];
    const out = applySecondRead(first, [rec({ declaredValue: "12.50" })], ["sodium"]);
    expect(out).toEqual({ nutrients: first, agreed: ["sodium"], disagreed: [] });
  });
  it("a different value or unit marks the row needs_review and keeps the first value", () => {
    expect(applySecondRead([rec({})], [rec({ declaredValue: "40" })], ["sodium"]).nutrients[0]).toMatchObject({ declaredValue: "400", extractionState: "needs_review" });
    expect(applySecondRead([rec({})], [rec({ declaredUnit: "g" })], ["sodium"]).disagreed).toEqual(["sodium"]);
  });
  it("unreadable or missing on the second read is a disagreement", () => {
    expect(applySecondRead([rec({})], [rec({ declaredValue: null, extractionState: "not_readable" })], ["sodium"]).disagreed).toEqual(["sodium"]);
    expect(applySecondRead([rec({})], [], ["sodium"]).disagreed).toEqual(["sodium"]);
    expect(applySecondRead([rec({})], null, ["sodium"]).nutrients[0].extractionState).toBe("needs_review");
  });
  it("first read had no value but the second found one → ask the user to read it (never take the second value)", () => {
    const first = [rec({ declaredValue: null, declaredUnit: null, extractionState: "not_declared", unavailableReason: "not_declared" })];
    const out = applySecondRead(first, [rec({})], ["sodium"]);
    expect(out.nutrients[0]).toMatchObject({ declaredValue: null, extractionState: "not_readable", unavailableReason: "not_readable" });
  });
  it("compares per column and leaves rows outside the targets untouched", () => {
    const first = [rec({}), rec({ basis: "per_serving", declaredValue: "120" }), rec({ nutrientId: "total_fat", declaredValue: "9", declaredUnit: "g" })];
    const second = [rec({}), rec({ basis: "per_serving", declaredValue: "12" }), rec({ nutrientId: "total_fat", declaredValue: "1", declaredUnit: "g" })];
    const out = applySecondRead(first, second, ["sodium"]);
    expect(out.nutrients.map((n) => n.extractionState)).toEqual(["awaiting_confirmation", "needs_review", "awaiting_confirmation"]);
    expect(out).toMatchObject({ agreed: [], disagreed: ["sodium"] });
  });
  it("a row with no basis matches the only row of that nutrient", () => {
    expect(applySecondRead([rec({ basis: null, extractionState: "needs_review" })], [rec({ basis: null })], ["sodium"]).agreed).toEqual(["sodium"]);
  });
});
