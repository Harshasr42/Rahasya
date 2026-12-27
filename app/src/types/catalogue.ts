import type { EvidenceStatus, NutrientRecord, QtyUnit } from "./nutrition";
import type { PackText, ProductInfo } from "@/contracts";

/** Where a record's values came from. Source reliability, identity match and extraction confidence stay separate concepts. */
export interface Provenance {
  sourceType: "OPEN_FOOD_FACTS" | "USER_UPLOADED_LABEL" | "VISION_AI_EXTRACTION" | "MANUFACTURER_SOURCE" | "GOVERNMENT_OR_RECOGNIZED_DATABASE" | "OTHER_EXTERNAL_SOURCE" | "RAHASYA_CATALOGUE" | "RAHASYA_COMMUNITY";
  recordId: string | null;
  url: string | null;
  retrievedAt: string | null;
  market: "INDIA" | "OTHER" | "UNKNOWN";
}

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
  /** Full category taxonomy tags (general to specific) and country tags, when the source gives them. */
  categoryTags?: string[];
  countriesTags?: string[];
  provenance?: Provenance;
}

export type ExtractResult =
  | { status: "ok"; scanId: string; product: ProductInfo; nutrients: NutrientRecord[]; pack?: PackText; isSample?: boolean; /** Every label check passed: usable before the user confirms. */ accepted?: boolean; /** Rows had the wrong "per" and were corrected: ask the user to check. */ basisFixed?: boolean }
  | { status: "retake"; issues: string[]; isSample?: boolean };
