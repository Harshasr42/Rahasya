"use client";
// Live resolver for the simulated bill: the SAME public barcode endpoint (catalogue → OFF, cache, throttle).
import { lookupBarcodeClient } from "@/lib/products";
import { asProduct, type Current } from "@/lib/productView";
import type { Lookup } from "./basket";

/** A record as a bill line's lookup, keeping its own source, ingredients and allergen tags. */
export function lookupOf(c: Current, sample = false): Lookup {
  if (!c.nutrients.some((n) => n.declaredValue !== null)) return { k: "no_nutrition", product: c.product };
  const src = c.product.dataSource;
  return {
    k: "nutrition",
    product: c.product,
    nutrients: c.nutrients,
    missing: c.missingEssentials ?? [],
    ingredients: c.ingredients ?? null,
    allergenTags: c.allergenTags,
    tracesTags: c.tracesTags,
    source: sample ? "sample" : src === "catalogue" || src === "community" ? src : "open_food_facts",
    ref: c.scanId.startsWith("cat:") ? c.scanId.slice(4) : sample ? c.scanId : undefined,
  };
}

export async function liveRetailLookup(code: string): Promise<Lookup> {
  const v = await lookupBarcodeClient(code);
  // Only an EXACT identity is used for a bill line; anything the user would have to confirm stays "unidentified" here.
  const p = asProduct(v);
  if (p) return lookupOf(p.current);
  if (v.k !== "error") return { k: "unidentified" };
  const reason = v.message === "lookup.rateLimited" ? "rate_limited" : v.message === "lookup.serviceUnavailable" ? "service_unavailable" : v.message === "app.offline" ? "offline" : "unavailable";
  return { k: "failed", reason };
}
