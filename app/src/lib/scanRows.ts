// DB row ↔ NutrientRecord mapping for scans (doc 05 §3).
import { PackTextZ, type PackText, type ProductInfo } from "@/contracts";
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

// T1 packet text (migration 0008, NOT YET APPLIED). Written and read only when SCANS_PACK_COLUMNS=1, so the live database
// keeps working before 0008 runs. Until then the text still reaches the user in the extract response.
export const packStored = () => process.env.SCANS_PACK_COLUMNS === "1";
export const PACK_COLS = "ingredients_text,allergen_statement,may_contain_statement,veg_mark,claims,best_before,mfg_date,pack_unreadable";
export const scanCols = () => (packStored() ? `${SCAN_COLS},${PACK_COLS}` : SCAN_COLS);

export interface PackRow {
  ingredients_text: string | null;
  allergen_statement: string | null;
  may_contain_statement: string | null;
  veg_mark: string | null;
  claims: string[] | null;
  best_before: string | null;
  mfg_date: string | null;
  pack_unreadable: string[] | null;
}

export const packToRow = (p: PackText): PackRow => ({
  ingredients_text: p.ingredients,
  allergen_statement: p.allergenStatement,
  may_contain_statement: p.mayContainStatement,
  veg_mark: p.vegMark,
  claims: p.claims,
  best_before: p.bestBefore,
  mfg_date: p.mfgDate,
  pack_unreadable: p.unreadable,
});

/** Undefined for a row without packet text (older scans, or 0008 not applied). Bad stored values are dropped, not trusted. */
export function rowToPack(r: Partial<PackRow>): PackText | undefined {
  if (!("ingredients_text" in r)) return undefined;
  const parsed = PackTextZ.safeParse({
    ingredients: r.ingredients_text ?? null,
    allergenStatement: r.allergen_statement ?? null,
    mayContainStatement: r.may_contain_statement ?? null,
    vegMark: r.veg_mark ?? null,
    claims: r.claims ?? [],
    bestBefore: r.best_before ?? null,
    mfgDate: r.mfg_date ?? null,
    unreadable: r.pack_unreadable ?? [],
  });
  return parsed.success ? parsed.data : undefined;
}
