import type { NutritionStatus, ProductCandidate } from "@/contracts/candidate";
import type { BarcodeLookup } from "@/lib/off/lookup";
import type { CatalogueProduct } from "@/types/catalogue";

/** What one source returns for one barcode. `detail` is SERVER-SIDE ONLY (it is how Quick View gets its nutrients);
 *  it is never serialised as-is — the route shapes the client response from it. */
export interface SourceHit {
  candidates: ProductCandidate[];
  nutrition: NutritionStatus;
  detail: { k: "catalogue"; products: CatalogueProduct[] } | { k: "off"; off: Extract<BarcodeLookup, { kind: "ok" | "incomplete" | "unrecognised_schema" }> };
}
