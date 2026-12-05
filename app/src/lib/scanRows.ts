// DB row ↔ NutrientRecord mapping for scans (doc 05 §3).
import type { ProductInfo } from "@/contracts";
import type { NutrientRecord } from "@/types/nutrition";

export interface ScanRow {
  id: string;
  product_name: string | null;
  brand: string | null;
  variant: string | null;
  net_qty: number | string | null;
  net_unit: "g" | "ml" | null;
  serving_qty: number | string | null;
  serving_unit: "g" | "ml" | null;
  pieces_per_serving: number | string | null;
  fssai_licence: string | null;
  created_at: string;
}
export interface ScanNutrientRow {
  id: string;
  scan_id: string;
  nutrient_id: NutrientRecord["nutrientId"];
  printed_name: string | null;
  declared_value: number | string | null;
  declared_unit: NutrientRecord["declaredUnit"];
  basis: NutrientRecord["basis"];
  source: NutrientRecord["source"];
  extraction_state: NutrientRecord["extractionState"];
  evidence_status: NutrientRecord["evidenceStatus"];
  unavailable_reason: NutrientRecord["unavailableReason"];
  original_value: number | string | null;
  original_unit: NutrientRecord["declaredUnit"];
  original_basis: NutrientRecord["basis"];
}

// Postgres numeric comes back as a string from PostgREST; keep it as a decimal string.
const s = (v: number | string | null): string | null => (v === null || v === undefined ? null : String(v));

export function rowToProduct(r: ScanRow): ProductInfo {
  return {
    name: r.product_name,
    brand: r.brand,
    variant: r.variant,
    netQty: s(r.net_qty),
    netUnit: r.net_unit,
    servingQty: s(r.serving_qty),
    servingUnit: r.serving_unit,
    piecesPerServing: s(r.pieces_per_serving),
    fssaiLicence: r.fssai_licence,
  };
}

export function rowToRecord(n: ScanNutrientRow, scan: ScanRow): NutrientRecord & { id: string } {
  const p = rowToProduct(scan);
  return {
    id: n.id,
    nutrientId: n.nutrient_id,
    printedName: n.printed_name ?? n.nutrient_id,
    declaredValue: s(n.declared_value),
    declaredUnit: n.declared_unit,
    basis: n.basis,
    servingQty: p.servingQty,
    servingUnit: p.servingUnit,
    netQty: p.netQty,
    netUnit: p.netUnit,
    piecesPerServing: p.piecesPerServing,
    pieceWeight: null,
    normalised: null,
    source: n.source,
    extractionState: n.extraction_state,
    evidenceStatus: n.evidence_status,
    unavailableReason: n.unavailable_reason,
    productId: scan.id,
    variantId: scan.id,
    capturedAt: scan.created_at,
    originalExtracted:
      n.original_value !== null || n.original_unit !== null
        ? { declaredValue: s(n.original_value), declaredUnit: n.original_unit, basis: n.original_basis }
        : undefined,
  };
}

export function recordToRow(r: NutrientRecord, scanId: string) {
  return {
    scan_id: scanId,
    nutrient_id: r.nutrientId,
    printed_name: r.printedName,
    declared_value: r.declaredValue,
    declared_unit: r.declaredUnit,
    basis: r.basis,
    source: r.source,
    extraction_state: r.extractionState,
    evidence_status: r.evidenceStatus,
    unavailable_reason: r.unavailableReason,
  };
}

export const SCAN_COLS = "id,product_name,brand,variant,net_qty,net_unit,serving_qty,serving_unit,pieces_per_serving,fssai_licence,created_at";
export const NUT_COLS =
  "id,scan_id,nutrient_id,printed_name,declared_value,declared_unit,basis,source,extraction_state,evidence_status,unavailable_reason,original_value,original_unit,original_basis";
