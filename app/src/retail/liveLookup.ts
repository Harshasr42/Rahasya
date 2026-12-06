"use client";
// Live resolver for the simulated bill: the SAME public barcode endpoint (catalogue → OFF, cache, throttle).
import { lookupBarcodeClient } from "@/lib/products";
import type { Lookup } from "./basket";

export async function liveRetailLookup(code: string): Promise<Lookup> {
  const v = await lookupBarcodeClient(code);
  if (v.k === "product") {
    const has = v.current.nutrients.some((n) => n.declaredValue !== null);
    if (!has) return { k: "no_nutrition", product: v.current.product };
    return {
      k: "nutrition",
      product: v.current.product,
      nutrients: v.current.nutrients,
      missing: v.current.missingEssentials ?? [],
      ingredients: v.current.ingredients ?? null,
      source: v.current.product.dataSource === "catalogue" ? "catalogue" : "open_food_facts",
    };
  }
  if (v.k === "not_found" || v.k === "variants") return { k: "unidentified" };
  const reason = v.message === "lookup.rateLimited" ? "rate_limited" : v.message === "lookup.serviceUnavailable" ? "service_unavailable" : v.message === "app.offline" ? "offline" : "unavailable";
  return { k: "failed", reason };
}
