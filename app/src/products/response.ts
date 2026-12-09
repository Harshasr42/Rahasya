// Shapes a Discovery into the public API response. The client receives validated candidates and the mapped record it
// needs for Quick View — never a raw provider payload. Pure and unit-tested.
import type { IdentityVerdict, NutritionStatus, ProductCandidate, ProviderId, ProviderStatus } from "@/contracts/candidate";
import type { Group } from "./classify";
import { checkBarcode } from "./barcode";
import type { Discovery, SourceId } from "./productDiscovery";
import type { SourceHit } from "./sources/types";
import type { CatalogueProduct } from "@/types/catalogue";
import type { NutrientId, NutrientRecord } from "@/types/nutrition";
import type { ProductInfo } from "@/contracts";

export type EntryRecord =
  | { k: "catalogue"; product: CatalogueProduct }
  | {
      k: "off";
      status: "ok" | "incomplete";
      reason: string | null;
      product: ProductInfo;
      nutrients: NutrientRecord[];
      missingEssentials: NutrientId[];
      countriesTags: string[];
      ingredients: string | null;
      allergenTags: string[];
      tracesTags: string[];
    };

export interface EntryView {
  index: number;
  source: SourceId;
  matchedCode: string;
  candidate: ProductCandidate;
  nutrition: NutritionStatus;
  cached: boolean;
  /** What Quick View needs for THIS candidate; null when the source had no readable nutrition (identity still stands). */
  record: EntryRecord | null;
}
export interface IdentityBlock {
  verdict: Exclude<IdentityVerdict, "none">;
  reasons: string[];
  scannedCode: string;
  canonicalCode: string | null;
  needsConfirmation: boolean;
  groups: Group[];
  providers: { source: ProviderId; status: ProviderStatus }[];
  incomplete: SourceId[];
}

export function entryRecord(hit: SourceHit, candidate: ProductCandidate): EntryRecord | null {
  const d = hit.detail;
  if (d.k === "catalogue") {
    const product = d.products.find((p) => p.id === candidate.sourceId);
    return product ? { k: "catalogue", product } : null;
  }
  const off = d.off;
  if (off.kind === "unrecognised_schema" || !off.data) return null;
  return {
    k: "off",
    status: off.kind,
    reason: off.kind === "incomplete" ? off.reason : null,
    product: off.data.product,
    nutrients: off.data.nutrients,
    missingEssentials: off.data.missingEssentials,
    countriesTags: off.data.countriesTags,
    ingredients: off.data.ingredients,
    allergenTags: off.data.allergenTags ?? [],
    tracesTags: off.data.tracesTags ?? [],
  };
}

export function shapeDiscovery(d: Discovery<SourceHit>): { status: number; body: unknown } {
  if (d.kind === "bad_barcode") return { status: 400, body: { error: { code: "bad_barcode", message: "Check the barcode digits." } } };
  if (d.kind === "cancelled") return { status: 499, body: { error: { code: "cancelled", message: "Cancelled." } } };
  const providers = d.providers.map((p) => ({ source: p.source, status: p.status }));
  const discovery = { verdict: d.kind === "unavailable" ? null : d.verdict, scannedCode: d.scannedCode, canonicalCode: d.canonicalCode, storeInternal: checkBarcode(d.scannedCode).kind === "store_internal", providers };
  if (d.kind === "unavailable")
    return {
      status: d.rateLimited ? 429 : 503,
      body: { error: d.rateLimited ? { code: "rate_limited", message: "Too many lookups right now." } : { code: "service_unavailable", message: "A product database did not answer." }, discovery },
    };
  if (d.kind === "none") return { status: 404, body: { error: { code: "not_found", message: "No exact match." }, discovery } };
  const entries: EntryView[] = d.entries.map((e, index) => ({ index, source: e.source, matchedCode: e.matchedCode, candidate: e.candidate, nutrition: e.nutrition, cached: e.cached, record: entryRecord(e.hit, e.candidate) }));
  const identity: IdentityBlock = {
    verdict: d.verdict,
    reasons: d.reasons,
    scannedCode: d.scannedCode,
    canonicalCode: d.canonicalCode,
    needsConfirmation: d.verdict !== "exact",
    groups: d.groups,
    providers,
    incomplete: d.incomplete,
  };
  return { status: 200, body: { status: "identified", identity, entries } };
}
