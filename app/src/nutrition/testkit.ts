// Test helper: builds a NutrientRecord with explicit, confirmed defaults.
import type { NutrientRecord } from "@/types/nutrition";

export function rec(over: Partial<NutrientRecord> = {}): NutrientRecord {
  return {
    nutrientId: "total_sugars",
    printedName: "Total Sugars",
    declaredValue: "12",
    declaredUnit: "g",
    basis: "per_serving",
    servingQty: "30",
    servingUnit: "g",
    netQty: null,
    netUnit: null,
    piecesPerServing: null,
    pieceWeight: null,
    normalised: null,
    source: "package_photo",
    extractionState: "user_confirmed",
    evidenceStatus: "user_confirmed_against_package",
    unavailableReason: null,
    productId: "p-test",
    variantId: "v-test",
    capturedAt: "2026-12-05T10:00:00Z",
    ...over,
  };
}
