// Test helper only: a minimal NutrientRecord.
import type { DeclaredUnit, NutrientId, NutrientRecord } from "@/types/nutrition";

export function mk(id: NutrientId, value: string | null, unit: DeclaredUnit | null = "g", over: Partial<NutrientRecord> = {}): NutrientRecord {
  return {
    nutrientId: id, printedName: id, declaredValue: value, declaredUnit: value === null ? null : unit, basis: "per_100g",
    servingQty: null, servingUnit: null, netQty: null, netUnit: null, piecesPerServing: null, pieceWeight: null, normalised: null,
    source: "open_food_facts", extractionState: "external_record", evidenceStatus: "external_community",
    unavailableReason: value === null ? "not_extracted" : null, productId: "p", variantId: "v", capturedAt: "2026-12-01", ...over,
  };
}
