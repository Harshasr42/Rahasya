// Maps Claude's tool output to NutrientRecords — doc 03 §4 (LLM gate, partial reads), T-10/T-12.
// The model only copies; this code decides states. Nothing is ever auto-confirmed.
import type { ExtractionToolOutput, ProductInfo } from "@/contracts";
import type { Basis, DeclaredUnit, NutrientRecord } from "@/types/nutrition";
import type { ExtractResult } from "@/types/catalogue";
import { validateRecords } from "./validate";

const UNIT_MAP: Record<string, DeclaredUnit> = { g: "g", mg: "mg", mcg: "mcg", "µg": "mcg", ug: "mcg", kcal: "kcal", kj: "kJ" };
const BASIS_MAP: Record<string, Basis> = {
  per_100g: "per_100g",
  "per 100 g": "per_100g",
  "per 100g": "per_100g",
  per_100ml: "per_100ml",
  "per 100 ml": "per_100ml",
  "per 100ml": "per_100ml",
  per_serving: "per_serving",
  "per serving": "per_serving",
  per_pack: "per_pack",
  "per pack": "per_pack",
};

export function normaliseUnit(u: string | null): DeclaredUnit | null {
  return u ? (UNIT_MAP[u.trim().toLowerCase()] ?? null) : null;
}
export function normaliseBasis(b: string | null): Basis | null {
  return b ? (BASIS_MAP[b.trim().toLowerCase()] ?? null) : null;
}

export function toProductInfo(o: ExtractionToolOutput): ProductInfo {
  const p = o.product;
  return {
    name: p.name,
    brand: p.brand,
    variant: p.variant,
    netQty: p.net_qty,
    netUnit: p.net_unit,
    servingQty: p.serving_qty,
    servingUnit: p.serving_unit,
    piecesPerServing: p.pieces_per_serving,
    fssaiLicence: p.fssai_licence,
  };
}

/** LLM gate + mapping. Unreadable or no table → retake with NO values (TC-IQ-06). */
export function mapExtraction(o: ExtractionToolOutput, scanId: string, capturedAt: string): ExtractResult {
  if (!o.image_quality.readable || !o.image_quality.nutrition_table_visible) {
    return { status: "retake", issues: o.image_quality.nutrition_table_visible ? o.image_quality.issues : ["no_table", ...o.image_quality.issues] };
  }
  const product = toProductInfo(o);
  const records: NutrientRecord[] = o.fields.map((f) => {
    const base = {
      nutrientId: f.nutrient_id,
      printedName: f.printed_name,
      servingQty: product.servingQty,
      servingUnit: product.servingUnit,
      netQty: product.netQty,
      netUnit: product.netUnit,
      piecesPerServing: product.piecesPerServing,
      pieceWeight: null,
      normalised: null,
      source: "package_photo" as const,
      evidenceStatus: "extracted_from_package_photo" as const,
      productId: scanId,
      variantId: scanId,
      capturedAt,
    };
    // Illegible → Not readable, value dropped even if the model offered one (never guess).
    if (!f.legible)
      return { ...base, declaredValue: null, declaredUnit: null, basis: normaliseBasis(f.basis), extractionState: "not_readable", unavailableReason: "not_readable" };
    if (f.value === null)
      return { ...base, declaredValue: null, declaredUnit: null, basis: normaliseBasis(f.basis), extractionState: "not_declared", unavailableReason: "not_declared" };
    const unit = normaliseUnit(f.unit);
    const basis = normaliseBasis(f.basis);
    return {
      ...base,
      declaredValue: f.value,
      declaredUnit: unit,
      basis,
      extractionState: unit && basis ? "awaiting_confirmation" : "needs_review",
      unavailableReason: null,
    };
  });
  return { status: "ok", scanId, product, nutrients: validateRecords(records).records };
}
