// TC-FL-02 (portion options) and comparable-portion conversion.
import { describe, expect, it } from "vitest";
import { defaultPortion, portionKinds, presetBase, portionToQuantity, stepPortion } from "./portion";
import { rec } from "./testkit";

describe("portion options", () => {
  it("TC-FL-02 no pieces option unless declared or measured by team", () => {
    expect(portionKinds([rec({ basis: "per_100g" })]).map((k) => k.kind)).toEqual(["servings", "quantity"]);
    expect(portionKinds([rec({ piecesPerServing: "3" })]).map((k) => k.kind)).toContain("pieces");
    expect(portionKinds([rec({ pieceWeight: { value: "10", unit: "g", origin: "measured_by_team" } })]).map((k) => k.kind)).toContain("pieces");
  });
  it("per 100 ml products offer millilitres, never grams", () => {
    const k = portionKinds([rec({ basis: "per_100ml", servingQty: null, servingUnit: null })]);
    expect(k).toEqual([{ kind: "quantity", unit: "ml" }]);
  });
  it("defaults to 1 / 0.5 / 1.5 servings for the first three people", () => {
    const r = [rec()];
    expect([0, 1, 2].map((i) => defaultPortion(r, i))).toEqual([
      { kind: "servings", count: "1" },
      { kind: "servings", count: "0.5" },
      { kind: "servings", count: "1.5" },
    ]);
  });
  it("stepping never goes below zero", () => {
    expect(stepPortion({ kind: "servings", count: "0.5" }, -1)).toEqual({ kind: "servings", count: "0" });
    expect(stepPortion({ kind: "servings", count: "0" }, -1)).toEqual({ kind: "servings", count: "0" });
    expect(stepPortion({ kind: "quantity", value: "30", unit: "g" }, 1)).toEqual({ kind: "quantity", value: "35", unit: "g" });
  });
  it("converts to a comparable physical amount only with declared data", () => {
    expect(portionToQuantity({ kind: "servings", count: "1.5" }, rec())).toEqual({ value: "45", unit: "g" });
    expect(portionToQuantity({ kind: "servings", count: "1" }, rec({ servingQty: null }))).toBeNull();
    expect(portionToQuantity({ kind: "pieces", count: "2" }, rec())).toBeNull();
    expect(portionToQuantity({ kind: "pack", fraction: "0.5" }, rec({ netQty: "150", netUnit: "g" }))).toEqual({ value: "75", unit: "g" });
  });
});

import { defaultChip, portionChips } from "./portion";
import { calculate } from "./engine";

describe("portion chips — only from the label", () => {
  it("serving + whole/half pack + custom when serving and net quantity are declared", () => {
    const chips = portionChips([rec({ basis: "per_100g", servingQty: "30", servingUnit: "g", netQty: "150", netUnit: "g" })]);
    expect(chips.map((c) => c.id)).toEqual(["serving", "pack", "half_pack", "custom"]);
    expect(chips.find((c) => c.id === "half_pack")).toMatchObject({ estimate: true, amount: { value: "75", unit: "g" } });
    expect(defaultChip(chips)?.id).toBe("serving");
  });
  it("no serving size, no pack size → only custom grams (nothing invented)", () => {
    const chips = portionChips([rec({ basis: "per_100g", servingQty: null, servingUnit: null })]);
    expect(chips.map((c) => c.id)).toEqual(["custom"]);
  });
  it("pieces only when declared", () => {
    expect(portionChips([rec({ basis: "per_100g" })]).some((c) => c.id === "piece")).toBe(false);
    expect(portionChips([rec({ basis: "per_100g", piecesPerServing: "3" })]).some((c) => c.id === "piece")).toBe(true);
  });
  it("net quantity in ml is never offered for a per-100 g product (no density assumed)", () => {
    const chips = portionChips([rec({ basis: "per_100g", netQty: "200", netUnit: "ml", servingQty: null, servingUnit: null })]);
    expect(chips.map((c) => c.id)).toEqual(["custom"]);
  });
  it("whole-pack chip calculates via the engine", () => {
    const r = rec({ basis: "per_100g", declaredValue: "20", netQty: "150", netUnit: "g" });
    const pack = portionChips([r]).find((c) => c.id === "pack")!;
    const c = calculate(r, pack.portion);
    expect(c.blocked ? null : c.value.toString()).toBe("30");
  });
  it("preset base falls back to the 100 g label base, then the pack, when no serving is declared", () => {
    const none = { servingQty: null, servingUnit: null };
    expect(presetBase([rec()])).toEqual({ qty: "30", unit: "g" });
    expect(presetBase([rec({ ...none, basis: "per_100g" })])).toEqual({ qty: "100", unit: "g" });
    expect(presetBase([rec({ ...none, basis: "per_100ml" })])).toEqual({ qty: "100", unit: "ml" });
    expect(presetBase([rec({ ...none, basis: "per_pack", netQty: "400", netUnit: "g" })])).toEqual({ qty: "400", unit: "g" });
    expect(presetBase([rec({ ...none, basis: "per_pack" })])).toBeNull();
  });
});
