// Shapes of the Trust Engine (src/trust). Plain JSON: the same types are used by the route and the screen.
import type { ProductCandidate } from "@/contracts/candidate";
import type { Basis, DeclaredUnit, ExtractionState, NutrientId, NutrientRecord } from "@/types/nutrition";

/** Where a value comes from. None of these is "official": the app has no regulatory product source. */
export type SourceType = "packet" | "correction" | "catalogue" | "off";
/** Why a record is allowed into the comparison. "user_confirmed" is never shown as barcode verified. */
export type MatchBasis = "your_packet" | "exact_barcode" | "user_confirmed";

export interface SourceRecord {
  key: string;
  type: SourceType;
  match: MatchBasis;
  name: string | null;
  barcode: string | null;
  url: string | null;
  retrievedAt: string | null;
  lastModified: string | null;
  nutrients: NutrientRecord[];
  ingredients: string | null;
  allergenTags: string[];
}

export type FieldState = "agrees" | "conflicts" | "single_source" | "missing" | "possibly_outdated" | "needs_verification";

export interface FieldValue {
  sourceKey: string;
  /** Exactly as the source states it; null = the source does not state it (never 0). */
  value: string | null;
  unit: DeclaredUnit | null;
  basis: Basis | null;
  review: ExtractionState | null;
  /** What was read before the user corrected it. Shown, never compared. */
  original?: { value: string | null; unit: DeclaredUnit | null; basis: Basis | null };
}

export interface FieldVerdict {
  field: NutrientId | "ingredients" | "allergens";
  state: FieldState;
  reason: string;
  values: FieldValue[];
}

export type CheckedSource = "rahasya_catalogue" | "rahasya_community" | "open_food_facts" | "off_search" | "store_master";
export type SourceStatus = "matched" | "no_match" | "unavailable" | "rate_limited" | "not_configured" | "not_searched";

export type IdentityState =
  /** The barcode on the user's pack matched a coherent record. */
  | "exact_barcode"
  /** The user confirmed which product this is (a candidate, or their own label). NOT barcode verification. */
  | "user_confirmed"
  | "needs_confirmation"
  | "unidentified";

export interface Offer {
  candidate: ProductCandidate;
  reasons: string[];
}

export interface TrustReport {
  identity: { state: IdentityState; reasons: string[] };
  sources: { id: CheckedSource; status: SourceStatus }[];
  /** Stated on every report: nothing here was checked against a regulator. */
  official: "none_supported";
  used: Omit<SourceRecord, "nutrients" | "ingredients" | "allergenTags">[];
  fields: FieldVerdict[];
  /** "Is this your product?" */
  offers: Offer[];
  notUsed: Offer[];
  /** The confirmed record could not be fetched, validated, or carries no nutrition. */
  insufficientData: boolean;
  checkedAt: string;
}

export interface TrustRequest {
  /** The barcode on the user's own pack (scanned or typed); null when there is none. */
  barcode: string | null;
  name: string | null;
  brand: string | null;
  variant: string | null;
  packText: string | null;
  current: {
    nutrients: NutrientRecord[];
    ingredients: string | null;
    allergenTags: string[];
    retrievedAt: string | null;
    lastModified: string | null;
    /** The user checked the label values and named the product themselves. */
    labelConfirmed: boolean;
  };
  /** A record the user answered "yes, this is my product" to. */
  confirmed: { source: "rahasya_catalogue" | "rahasya_community" | "open_food_facts" | "off_search"; sourceId: string; barcode: string | null } | null;
}
