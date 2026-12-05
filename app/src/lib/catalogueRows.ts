// catalogue_products / catalogue_nutrients rows → CatalogueProduct (doc 04 §2).
import type { CatalogueProduct } from "@/types/catalogue";
import type { NutrientRecord } from "@/types/nutrition";

export const CATALOGUE_SELECT =
  "id,name,brand,variant,net_qty,net_unit,barcode,category,serving_qty,serving_unit,pieces_per_serving,ingredients,allergens_declared,fssai_licence,evidence_status,last_verified_at,recall_status,conflicts,catalogue_nutrients(id,nutrient_id,printed_name,declared_value,declared_unit,basis,unavailable_reason)";

type Num = number | string | null;
const s = (v: Num): string | null => (v === null || v === undefined ? null : String(v));

export interface CatalogueRow {
  id: string;
  name: string;
  brand: string;
  variant: string;
  net_qty: Num;
  net_unit: "g" | "ml";
  barcode: string | null;
  category: string;
  serving_qty: Num;
  serving_unit: "g" | "ml" | null;
  pieces_per_serving: Num;
  ingredients: string;
  allergens_declared: string | null;
  fssai_licence: string | null;
  evidence_status: CatalogueProduct["evidenceStatus"];
  last_verified_at: string;
  recall_status: string;
  conflicts: string | null;
  catalogue_nutrients: {
    id: string;
    nutrient_id: NutrientRecord["nutrientId"];
    printed_name: string;
    declared_value: Num;
    declared_unit: NutrientRecord["declaredUnit"];
    basis: NutrientRecord["basis"];
    unavailable_reason: NutrientRecord["unavailableReason"];
  }[];
}

export function rowToCatalogue(r: CatalogueRow): CatalogueProduct {
  return {
    id: r.id,
    name: r.name,
    brand: r.brand,
    variant: r.variant,
    netQty: s(r.net_qty) as string,
    netUnit: r.net_unit,
    barcode: r.barcode,
    category: r.category,
    servingQty: s(r.serving_qty),
    servingUnit: r.serving_unit,
    ingredients: r.ingredients,
    allergensDeclared: r.allergens_declared,
    fssaiLicence: r.fssai_licence,
    evidenceStatus: r.evidence_status,
    lastVerifiedAt: r.last_verified_at,
    recallStatus: "not_checked_by_app",
    isSample: false,
    conflicts: r.conflicts ? [r.conflicts] : [],
    nutrients: r.catalogue_nutrients.map((n) => ({
      id: n.id,
      nutrientId: n.nutrient_id,
      printedName: n.printed_name,
      declaredValue: s(n.declared_value),
      declaredUnit: n.declared_unit,
      basis: n.basis,
      servingQty: s(r.serving_qty),
      servingUnit: r.serving_unit,
      netQty: s(r.net_qty),
      netUnit: r.net_unit,
      piecesPerServing: s(r.pieces_per_serving),
      pieceWeight: null,
      normalised: null,
      source: "catalogue_double_transcription",
      extractionState: n.declared_value === null ? (n.unavailable_reason === "not_readable" ? "not_readable" : "not_declared") : "user_confirmed",
      evidenceStatus: r.evidence_status,
      unavailableReason: n.unavailable_reason,
      productId: r.id,
      variantId: r.id,
      capturedAt: r.last_verified_at,
    })),
  };
}
