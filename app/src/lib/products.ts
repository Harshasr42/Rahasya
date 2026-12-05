"use client";
// Client calls to the public product endpoints (no sign-in needed). Network loss is reported as "offline", never as a
// successful or empty result.
import type { CatalogueProduct } from "@/types/catalogue";
import { barcodeView, LOOKUP_ERROR, type BarcodeView } from "./productView";

const isOffline = () => typeof navigator !== "undefined" && navigator.onLine === false;

export async function lookupBarcodeClient(code: string, signal?: AbortSignal): Promise<BarcodeView> {
  if (isOffline()) return { k: "error", ...LOOKUP_ERROR.offline };
  try {
    const res = await fetch(`/api/products/barcode/${encodeURIComponent(code)}`, { signal, cache: "no-store" });
    return barcodeView(res.status, await res.json().catch(() => null));
  } catch (e) {
    if ((e as Error).name === "AbortError") throw e;
    return { k: "error", ...LOOKUP_ERROR.offline };
  }
}

export type SearchResult = { ok: true; products: CatalogueProduct[] } | { ok: false; message: string };

export async function searchCatalogue(params: { q: string } | { id: string }, signal?: AbortSignal): Promise<SearchResult> {
  if (isOffline()) return { ok: false, message: LOOKUP_ERROR.offline.message };
  const qs = "q" in params ? `q=${encodeURIComponent(params.q)}` : `id=${encodeURIComponent(params.id)}`;
  try {
    const res = await fetch(`/api/products/search?${qs}`, { signal, cache: "no-store" });
    const body = (await res.json().catch(() => null)) as { products?: CatalogueProduct[]; error?: { code: string } } | null;
    if (res.ok && body?.products) return { ok: true, products: body.products };
    if (res.status === 429) return { ok: false, message: "lookup.rateLimited" };
    if (res.status === 404) return { ok: true, products: [] };
    return { ok: false, message: "search.failed" };
  } catch (e) {
    if ((e as Error).name === "AbortError") throw e;
    return { ok: false, message: LOOKUP_ERROR.offline.message };
  }
}
