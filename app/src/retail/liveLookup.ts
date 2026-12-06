"use client";
// Live resolver for the simulated bill: the SAME public barcode endpoint (catalogue → OFF, cache, throttle).
import { lookupBarcodeClient } from "@/lib/products";
import { asProduct } from "@/lib/productView";
import type { Lookup } from "./basket";

export async function liveRetailLookup(code: string): Promise<Lookup> {
  const v = await lookupBarcodeClient(code);
  // Only an EXACT identity is used for a bill line; anything the user would have to confirm stays "unidentified" here.
  const p = asProduct(v);
  if (p) {
    const c = p.current;
    const has = c.nutrients.some((n) => n.declaredValue !== null);
    if (!has) return { k: "no_nutrition", product: c.product };
    return {
      k: "nutrition",
      product: c.product,
      nutrients: c.nutrients,
      missing: c.missingEssentials ?? [],
      ingredients: c.ingredients ?? null,
      source: c.product.dataSource === "catalogue" ? "catalogue" : "open_food_facts",
    };
  }
  if (v.k !== "error") return { k: "unidentified" };
  const reason = v.message === "lookup.rateLimited" ? "rate_limited" : v.message === "lookup.serviceUnavailable" ? "service_unavailable" : v.message === "app.offline" ? "offline" : "unavailable";
  return { k: "failed", reason };
}
