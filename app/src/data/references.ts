// Reference registry (minimal P0) — doc 03 §9 (T-44).
// Only user targets carry a value in P0. FSSAI/ICMR entries are metadata only: no DGI/IFCT values are reproduced.

export interface ReferenceEntry {
  id: string;
  type: "fssai_label_reference_intake" | "icmr_dietary_guidance" | "user_target" | "user_reported_professional_target";
  purpose: string;
  population: string;
  basis: string;
  unit: string;
  timeBasis: "per_day" | "per_serving";
  source: string;
  version: string;
  applicableFrom?: string;
  limitations: string;
  licenceStatus: "ok" | "permission_required" | "unknown";
  verificationStatus: "verified" | "unverified";
  /** ONLY for user targets in P0. */
  value?: string;
}

export const REFERENCES: readonly ReferenceEntry[] = [
  {
    id: "fssai-label-ri",
    type: "fssai_label_reference_intake",
    purpose: "Label context (%RDA on packs) for an average adult",
    population: "Average adult",
    basis: "label",
    unit: "various",
    timeBasis: "per_day",
    source: "FSSAI Labelling & Display Regulations 2020 (and amendments)",
    version: "unverified",
    limitations: "Not a personal target. Never used for a % in RAHASYA.",
    licenceStatus: "unknown",
    verificationStatus: "unverified",
  },
  {
    id: "icmr-dgi-2024",
    type: "icmr_dietary_guidance",
    purpose: "Population dietary guidance",
    population: "Indian population",
    basis: "diet",
    unit: "various",
    timeBasis: "per_day",
    source: "ICMR-NIN Dietary Guidelines for Indians 2024 (external citation only)",
    version: "2024",
    limitations: "Not reproducible in-product without NIN written permission. Never used for a % in RAHASYA.",
    licenceStatus: "permission_required",
    verificationStatus: "unverified",
  },
];

/** Only these reference types may produce a % (TC-FL-03). */
export const PERCENT_ALLOWED_TYPES: readonly ReferenceEntry["type"][] = ["user_target", "user_reported_professional_target"];

export function referenceCanShowPercent(e: Pick<ReferenceEntry, "type" | "value" | "unit" | "timeBasis">): boolean {
  return PERCENT_ALLOWED_TYPES.includes(e.type) && Boolean(e.value) && Boolean(e.unit) && e.timeBasis === "per_day";
}
