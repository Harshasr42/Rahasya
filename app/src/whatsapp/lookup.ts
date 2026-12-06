// WhatsApp's barcode lookup, on the shared discovery pipeline. A product is read out ONLY when its identity is exact;
// a likely/ambiguous/different match is "unsure" and the user is sent to the app, never told about a guessed product.
import type { Discovery } from "@/products/productDiscovery";
import type { SourceHit } from "@/products/sources/types";
import type { WaProduct } from "./reply";

export type WaLookup = WaProduct | "not_found" | "unavailable" | "unsure";

export function createWaLookup(discover: (code: string) => Promise<Discovery<SourceHit>>) {
  return async (code: string): Promise<WaLookup> => {
    const d = await discover(code);
    if (d.kind === "none" || d.kind === "bad_barcode") return "not_found";
    if (d.kind !== "found") return "unavailable"; // unavailable | cancelled
    if (d.verdict !== "exact") return "unsure";
    const lead = d.entries[d.groups[0].lead];
    const det = lead.hit.detail;
    if (det.k === "off" && det.off.kind !== "unrecognised_schema" && det.off.data) {
      const { product, nutrients } = det.off.data;
      return { name: product.name, brand: product.brand, nutrients, source: "open_food_facts" };
    }
    if (det.k === "catalogue") {
      const p = det.products.find((x) => x.id === lead.candidate.sourceId);
      if (p) return { name: p.name, brand: p.brand, nutrients: p.nutrients, source: "catalogue" };
    }
    return "unsure"; // identified, but no readable nutrition to read out
  };
}
