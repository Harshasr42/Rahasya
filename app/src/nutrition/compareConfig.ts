// Comparison tuning. These are configurable heuristics for comparing two products, NOT clinical thresholds and not a
// medical claim. Change values here only; every engine reads them from this one object.
import type { NutrientId } from "@/types/nutrition";

export const COMPARE_CONFIG = {
  /** Two amounts within this relative band (or absolute floor) are SIMILAR, not better/worse. */
  similarRel: 0.05,
  similarAbs: { energy: 5, default: 0.1 } as Record<string, number>,
  /** A worsening of a limit nutrient at or above this relative change is "significant". */
  significantRel: 0.25,
  /** Nutrients generally advised to be limited: a worsening here is always a trade-off, never offset by protein/fibre. */
  limitNutrients: ["added_sugars", "sodium", "saturated_fat", "trans_fat"] as NutrientId[],
  direction: {
    energy: "lower",
    total_sugars: "lower",
    added_sugars: "lower",
    sodium: "lower",
    saturated_fat: "lower",
    trans_fat: "lower",
    total_fat: "lower",
    cholesterol: "lower",
    protein: "higher",
    fibre: "higher",
  } as Partial<Record<NutrientId, "lower" | "higher">>,
  weights: { added_sugars: 3, sodium: 3, saturated_fat: 3, trans_fat: 3, total_sugars: 2, energy: 1, total_fat: 1, protein: 1, fibre: 1, cholesterol: 1 } as Partial<Record<NutrientId, number>>,
  /** Limit nutrients whose value on the original but absence on the candidate blocks a recommendation. */
  mustKnowIfOriginalKnown: ["total_sugars", "sodium", "saturated_fat"] as NutrientId[],
};
