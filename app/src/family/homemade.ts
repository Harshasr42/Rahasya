// Homemade food the user types into Add Food → ordinary nutrient records, so the same engine computes the portion.
// A blank box is unavailable (never 0); a typed 0 stays 0. Weight/volume units are read as "per 100"; bowl, cup, piece
// and serving as "per one of those", because no conversion between them exists.
import type { NutrientId, NutrientRecord, Portion } from "@/types/nutrition";

export const HOMEMADE_FIELDS: { id: NutrientId; unit: "kcal" | "g" | "mg" }[] = [
  { id: "energy", unit: "kcal" },
  { id: "protein", unit: "g" },
  { id: "total_sugars", unit: "g" },
  { id: "added_sugars", unit: "g" },
  { id: "sodium", unit: "mg" },
  { id: "saturated_fat", unit: "g" },
  { id: "fibre", unit: "g" },
];
export const HOMEMADE_UNITS = ["serving", "bowl", "cup", "piece", "g", "ml"] as const;
export type HomemadeUnit = (typeof HOMEMADE_UNITS)[number];

export const isAmount = (v: string) => /^\d{1,5}(\.\d{1,2})?$/.test(v);

export function homemadeRecords(ref: string, values: Partial<Record<NutrientId, string>>, unit: HomemadeUnit, at: string): NutrientRecord[] {
  const basis = unit === "g" ? "per_100g" : unit === "ml" ? "per_100ml" : "per_serving";
  return HOMEMADE_FIELDS.map((f) => {
    const raw = values[f.id]?.trim() ?? "";
    const value = isAmount(raw) ? raw : null;
    return {
      nutrientId: f.id,
      printedName: f.id,
      declaredValue: value,
      declaredUnit: value === null ? null : f.unit,
      basis,
      servingQty: null,
      servingUnit: null,
      netQty: null,
      netUnit: null,
      piecesPerServing: null,
      pieceWeight: null,
      normalised: null,
      source: "user_entry",
      extractionState: value === null ? "not_declared" : "user_confirmed",
      evidenceStatus: value === null ? "unavailable" : "user_confirmed_against_package",
      unavailableReason: value === null ? "not_declared" : null,
      productId: ref,
      variantId: ref,
      capturedAt: at,
    };
  });
}

export const homemadePortion = (unit: HomemadeUnit, quantity: string): Portion => (unit === "g" || unit === "ml" ? { kind: "quantity", value: quantity, unit } : { kind: "servings", count: quantity });
