import type { EvidenceStatus, NutrientRecord, QtyUnit } from "./nutrition";
import type { ProductInfo } from "@/contracts";

/** Catalogue record — doc 04 §2. Real rows come only from the team's reconciled double transcription. */
export interface CatalogueProduct {
  id: string;
  name: string;
  brand: string;
  variant: string;
  netQty: string;
  netUnit: QtyUnit;
  barcode: string | null;
  category: string;
  servingQty: string | null;
  servingUnit: QtyUnit | null;
  ingredients: string | null;
  /** Verbatim; null = not available. "none declared" ≠ "allergen-free". */
  allergensDeclared: string | null;
  fssaiLicence: string | null;
  evidenceStatus: EvidenceStatus;
  lastVerifiedAt: string;
  recallStatus: "not_checked_by_app";
  nutrients: NutrientRecord[];
  /** Fixture rows: shown with "Sample — not live"; never mixed with real rows. */
  isSample: boolean;
  /** TC-ALT-06: listed package-vs-manufacturer conflicts. */
  conflicts?: string[];
}

export type ExtractResult =
  | { status: "ok"; scanId: string; product: ProductInfo; nutrients: NutrientRecord[]; isSample?: boolean }
  | { status: "retake"; issues: string[]; isSample?: boolean };
