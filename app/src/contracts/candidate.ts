// ProductCandidate: WHO a product might be, as one source states it. Identity only — no nutrient values, no trust or
// verification claim (those are later phases). Every external response is parsed into this shape before it enters the
// app; raw provider payloads never reach the client. A candidate is evidence, never a trusted catalogue entry.
import { z } from "zod";

export const CandidateSourceZ = z.enum(["rahasya_catalogue", "rahasya_community", "open_food_facts", "off_search"]);
export type CandidateSource = z.infer<typeof CandidateSourceZ>;

/** The only image hosts a candidate may reference (Open Food Facts production + staging, CC BY-SA). Never fetched server-side. */
export const OFF_IMAGE_HOSTS = ["images.openfoodfacts.org", "images.openfoodfacts.net"] as const; // .net = staging
const imageUrl = z
  .url({ protocol: /^https$/, hostname: /^images\.openfoodfacts\.(org|net)$/ })
  .max(300);
const text = (n: number) => z.string().trim().min(1).max(n);

export const ProductCandidateZ = z.object({
  source: CandidateSourceZ,
  /** The source's own id (catalogue row id, OFF code). Kept so the candidate can be re-fetched or compared later. */
  sourceId: text(80),
  sourceUrl: z.url({ protocol: /^https$/ }).max(300).nullable(),
  retrievedAt: z.iso.datetime().nullable(),
  /** The barcode AS THE SOURCE STATES IT (digits only). The scanned code is kept separately by the caller. */
  barcode: z.string().regex(/^\d{4,14}$/).nullable(),
  brand: text(120).nullable(),
  name: text(200).nullable(),
  /** A real variant/flavour from the source. NEVER derived from a pack quantity, and null when the source has none. */
  variant: text(120).nullable(),
  /** Pack size, separately: one unit's quantity as a decimal string in g or ml; null unless both are stated. */
  packQty: z.string().regex(/^\d+(\.\d+)?$/).nullable(),
  packUnit: z.enum(["g", "ml"]).nullable(),
  packCount: z.number().int().min(2).max(999).nullable(),
  /** The pack text exactly as the source wrote it ("60g", "70"). */
  packText: text(60).nullable(),
  manufacturer: text(160).nullable(),
  market: z.enum(["INDIA", "OTHER", "UNKNOWN"]),
  countriesTags: z.array(z.string().max(60)).max(60),
  categoryTags: z.array(z.string().max(80)).max(60),
  imageUrl: imageUrl.nullable(),
  /** Fixture/sample catalogue rows are shown as samples and never mixed with real ones. */
  isSample: z.boolean(),
  /** Where the identity claim comes from; "curated" is the double-transcribed catalogue, "community" is OFF. */
  evidence: z.enum(["curated", "community"]),
});
export type ProductCandidate = z.infer<typeof ProductCandidateZ>;

/** Whether usable nutrition travelled with the record. Separate from identity: a known product may have none. */
export const NutritionStatusZ = z.enum(["available", "partial", "none", "unreadable"]);
export type NutritionStatus = z.infer<typeof NutritionStatusZ>;

export const IdentityVerdictZ = z.enum(["exact", "likely", "ambiguous", "different_variant", "different_pack", "different_market", "none", "insufficient"]);
export type IdentityVerdict = z.infer<typeof IdentityVerdictZ>;

/** Every provider that can be ASKED (a superset of candidate sources: the store master answers but is not a candidate source). */
export const ProviderIdZ = z.enum(["rahasya_catalogue", "rahasya_community", "open_food_facts", "off_search", "store_master"]);
export type ProviderId = z.infer<typeof ProviderIdZ>;

/** "skipped": not asked, because a RAHASYA record (curated, or agreed by the community) already answered exactly. */
export const ProviderStatusZ = z.enum(["match", "multiple", "no_match", "rate_limited", "timeout", "unavailable", "not_configured", "skipped"]);
export type ProviderStatus = z.infer<typeof ProviderStatusZ>;

/** What the user (or the system) did to settle identity. Never a regulatory or nutritional verification. */
export const ConfirmedByZ = z.enum(["auto", "user", "manual"]);
export type ConfirmedBy = z.infer<typeof ConfirmedByZ>;

/** Typed by the user when no source could identify the product. Distinguishable from any source-matched candidate. */
export const ManualIdentityZ = z.object({
  brand: text(120).nullable(),
  name: text(200),
  variant: text(120).nullable(),
  packText: text(60).nullable(),
});
export type ManualIdentity = z.infer<typeof ManualIdentityZ>;

/** The Phase 3 handoff. Self-contained: a snapshot of the chosen candidate, not a reference into a component's array. */
export const IdentityHandoffZ = z.object({
  verdict: IdentityVerdictZ,
  /** Why the classifier reached the verdict (stable codes). */
  reasons: z.array(z.string().max(60)).max(20),
  confirmedBy: ConfirmedByZ,
  decidedAt: z.iso.datetime(),
  /** The barcode exactly as scanned/typed, and its canonical 14-digit form. */
  scannedBarcode: z.string().regex(/^\d{4,14}$/).nullable(),
  canonicalBarcode: z.string().regex(/^\d{14}$/).nullable(),
  candidate: ProductCandidateZ.nullable(),
  manual: ManualIdentityZ.nullable(),
  nutrition: NutritionStatusZ.nullable(),
  /** Providers asked, with their own outcomes. */
  providers: z.array(z.object({ source: ProviderIdZ, status: ProviderStatusZ })).max(8),
});
export type IdentityHandoff = z.infer<typeof IdentityHandoffZ>;
