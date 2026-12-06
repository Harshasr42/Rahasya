import { describe, expect, it } from "vitest";
import { amountsFor } from "./amounts";
import { rec } from "@/nutrition/testkit";

const per100 = (nutrientId: import("@/types/nutrition").NutrientId, v: string | null, unit: "g" | "mg" | "kcal" | "kJ" = "g") =>
  rec({ nutrientId, declaredValue: v, declaredUnit: v === null ? null : unit, basis: "per_100g", unavailableReason: v === null ? "not_declared" : null, extractionState: "user_confirmed" });

describe("amountsFor (engine-computed, canonical units)", () => {
  const records = [per100("total_sugars", "35"), per100("sodium", "120", "mg"), per100("energy", "1674", "kJ"), per100("added_sugars", null)];
  const a = amountsFor(records, { kind: "quantity", value: "30", unit: "g" });
  it("scales per 100 g to the portion", () => expect(a.total_sugars.value).toBe("10.5"));
  it("mg → g", () => expect(a.sodium.value).toBe("0.036"));
  it("kJ → kcal", () => expect(Number(a.energy.value)).toBeCloseTo(120.03, 1));
  it("not declared → null, never 0", () => expect(a.added_sugars.value).toBeNull());
  it("a nutrient absent from the record → null", () => expect(a.protein.value).toBeNull());
  it("each value carries its formula", () => expect(a.total_sugars.formula).toBeTruthy());
});
