// Rahasya curated catalogue → candidates. Catalogue rows are the trusted internal source, but a row is only ever READ
// here: nothing in discovery writes to the catalogue.
import { ProductCandidateZ, type NutritionStatus, type ProductCandidate } from "@/contracts/candidate";
import { ESSENTIALS } from "@/nutrition/essentials";
import { CATALOGUE_SELECT, rowToCatalogue, type CatalogueRow } from "@/lib/catalogueRows";
import type { CatalogueProduct } from "@/types/catalogue";
import type { SourceAdapter } from "../productDiscovery";
import type { SourceHit } from "./types";

const t = (s: string | null | undefined) => (s?.trim() ? s.trim() : null);

export function catalogueCandidate(p: CatalogueProduct): ProductCandidate | null {
  const parsed = ProductCandidateZ.safeParse({
    source: "rahasya_catalogue",
    sourceId: p.id,
    sourceUrl: null,
    retrievedAt: /^\d{4}-\d{2}-\d{2}$/.test(p.lastVerifiedAt) ? `${p.lastVerifiedAt}T00:00:00.000Z` : null,
    barcode: p.barcode && /^\d{4,14}$/.test(p.barcode) ? p.barcode : null,
    brand: t(p.brand),
    name: t(p.name),
    variant: t(p.variant),
    packQty: /^\d+(\.\d+)?$/.test(p.netQty) ? p.netQty : null,
    packUnit: p.netUnit,
    packCount: null,
    packText: null,
    manufacturer: null,
    market: "UNKNOWN", // the catalogue records no market; none is claimed
    countriesTags: [],
    categoryTags: p.categoryTags?.slice(0, 60) ?? [],
    imageUrl: null,
    isSample: p.isSample,
    evidence: "curated",
  });
  return parsed.success ? parsed.data : null;
}

export function catalogueNutrition(products: CatalogueProduct[]): NutritionStatus {
  const have = (p: CatalogueProduct) => ESSENTIALS.filter((id) => p.nutrients.some((n) => n.nutrientId === id && n.declaredValue !== null)).length;
  const best = Math.max(0, ...products.map(have));
  return best === 0 ? "none" : best === ESSENTIALS.length ? "available" : "partial";
}

/** The minimal query surface used (a Supabase client satisfies it); injected so the adapter is testable. */
export interface CatalogueDb {
  from(table: "catalogue_products"): {
    select(cols: string): { eq(col: "barcode", v: string): PromiseLike<{ data: unknown[] | null; error: unknown }> };
  };
}

export function createCatalogueAdapter(getDb: () => CatalogueDb | null): SourceAdapter<SourceHit> {
  return {
    id: "rahasya_catalogue",
    priority: 0,
    accepts: "gtin",
    async lookup(code) {
      const db = getDb();
      if (!db) return { kind: "not_configured" };
      const r = await db.from("catalogue_products").select(CATALOGUE_SELECT).eq("barcode", code);
      if (r.error) return { kind: "unavailable" };
      if (!r.data?.length) return { kind: "not_found" };
      const products = (r.data as unknown as CatalogueRow[]).map(rowToCatalogue);
      const candidates = products.map(catalogueCandidate);
      // A row that cannot be described as a candidate is a data problem, not "no match".
      if (candidates.some((c) => c === null)) return { kind: "unavailable" };
      return {
        kind: "found",
        payload: { candidates: candidates as ProductCandidate[], nutrition: catalogueNutrition(products), detail: { k: "catalogue", products } },
        sourceRef: null,
        retrievedAt: null,
        cached: false,
      };
    },
  };
}
