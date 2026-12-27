// Shared nutrition types — doc 03 §2, §3, §5.1 (T-02).

export type Basis = "per_100g" | "per_100ml" | "per_serving" | "per_pack";
export const BASES: readonly Basis[] = ["per_100g", "per_100ml", "per_serving", "per_pack"];

export type ExtractionState =
  | "awaiting_confirmation"
  | "needs_review"
  | "corrected_by_user"
  | "user_confirmed"
  | "not_readable"
  | "not_declared"
  /** Value taken from an external community record (Open Food Facts); calculable, always labelled, never "confirmed". */
  | "external_record";

export type UnavailableReason = "not_declared" | "not_readable" | "not_extracted" | "not_applicable";

export type Source =
  | "package_photo"
  | "user_correction"
  | "user_entry"
  | "catalogue_double_transcription"
  | "manufacturer"
  | "open_food_facts"
  /** Shared by RAHASYA users (0007): one entry, or a community-agreed version. Never "checked by RAHASYA". */
  | "community"
  /** Copied from a web listing (shown live with its link, never stored). */
  | "web"
  /** The same product in another pack size: that pack's values, not this one's. */
  | "other_pack"
  /** Worked out by code from the ingredient order or a typical food; not a label value. */
  | "estimate";

/** Keys for the exact doc 03 §2 statuses; wording lives in messages/en.json (evidence.*). */
export type EvidenceStatus =
  | "extracted_from_package_photo"
  | "user_confirmed_against_package"
  | "double_transcribed"
  | "manufacturer_corroborated"
  | "lab_tested"
  | "partially_checked"
  | "not_checked"
  | "unavailable"
  | "failed"
  | "not_applicable"
  /** Community data (Open Food Facts) — not checked against the user's packet. Ranks 0: never "verified". */
  | "external_community"
  /** RAHASYA users' shared values (0007): matching entries from 2+ people / one user / users differ / chosen in review. */
  | "community_agreed"
  | "community_single"
  | "community_conflict"
  | "community_admin"
  /** Read from the user's label photo and every check passed, but the user has not confirmed it. */
  | "live_decoded"
  | "web_listing"
  | "other_pack"
  | "estimated";

/** Evidence ladder rank (steps 1–5). Mixed/limited statuses rank 0. */
export const EVIDENCE_RANK: Record<EvidenceStatus, number> = {
  extracted_from_package_photo: 1,
  user_confirmed_against_package: 2,
  double_transcribed: 3,
  manufacturer_corroborated: 4,
  lab_tested: 5,
  partially_checked: 0,
  not_checked: 0,
  unavailable: 0,
  failed: 0,
  not_applicable: 0,
  external_community: 0,
  community_agreed: 0,
  community_single: 0,
  community_conflict: 0,
  community_admin: 0,
  live_decoded: 0,
  web_listing: 0,
  other_pack: 0,
  estimated: 0,
};

export const NUTRIENT_IDS = [
  "energy",
  "protein",
  "carbohydrate",
  "total_sugars",
  "added_sugars",
  "total_fat",
  "saturated_fat",
  "trans_fat",
  "sodium",
  "salt",
  "fibre",
  "cholesterol",
] as const;
export type NutrientId = (typeof NUTRIENT_IDS)[number];

export type DeclaredUnit = "g" | "mg" | "mcg" | "kcal" | "kJ";
export type QtyUnit = "g" | "ml";

export interface OriginalValue {
  declaredValue: string | null;
  declaredUnit: DeclaredUnit | null;
  basis: Basis | null;
}

export interface NutrientRecord {
  /** DB row id (scan_nutrients) when persisted. */
  id?: string;
  nutrientId: NutrientId;
  printedName: string;
  /** Decimal string as printed; null if unavailable. */
  declaredValue: string | null;
  declaredUnit: DeclaredUnit | null;
  basis: Basis | null;
  servingQty: string | null;
  servingUnit: QtyUnit | null;
  netQty: string | null;
  netUnit: QtyUnit | null;
  piecesPerServing: string | null;
  pieceWeight: { value: string; unit: "g"; origin: "declared" | "measured_by_team" } | null;
  normalised: { value: string; unit: "g" | "kcal" } | null;
  source: Source;
  extractionState: ExtractionState;
  evidenceStatus: EvidenceStatus;
  /** Required when declaredValue is null. */
  unavailableReason: UnavailableReason | null;
  productId: string;
  variantId: string;
  capturedAt: string;
  /** Kept when a user corrects an extracted value (TC-PROV-02). */
  originalExtracted?: OriginalValue;
  /** Estimates only: the lowest and highest value the ingredient order allows, in the declared unit and basis. */
  range?: { low: string; high: string };
  /** Internal only — never displayed (patch 1). */
  modelConfidence?: number;
}

export type Portion =
  | { kind: "servings"; count: string }
  | { kind: "quantity"; value: string; unit: QtyUnit }
  | { kind: "pieces"; count: string }
  /** Fraction of the pack; anything other than 1 needs a known net quantity. */
  | { kind: "pack"; fraction: string };

export type BlockReason =
  | "basis_unclear"
  | "unit_mismatch"
  | "serving_size_unknown"
  | "pack_size_unknown"
  | "piece_weight_unknown"
  | "not_confirmed"
  | "needs_review"
  | "invalid_portion"
  | UnavailableReason;
