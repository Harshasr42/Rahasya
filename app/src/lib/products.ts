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

export type SearchResult =
  /** hasMore: the server found more matches than it returned (explicit, not guessed from the count). */
  | { ok: true; products: CatalogueProduct[]; hasMore: boolean }
  | { ok: false; message: string; retry: boolean };

export const SEARCH_TIMEOUT_MS = 8000;

/** Catalogue search. A user cancel rejects with AbortError; a slow server is reported as a retryable timeout. */
export async function searchCatalogue(params: { q: string } | { id: string }, signal?: AbortSignal, timeoutMs = SEARCH_TIMEOUT_MS): Promise<SearchResult> {
  if (isOffline()) return { ok: false, ...LOOKUP_ERROR.offline };
  const qs = "q" in params ? `q=${encodeURIComponent(params.q)}` : `id=${encodeURIComponent(params.id)}`;
  const timeout = AbortSignal.timeout(timeoutMs);
  try {
    const res = await fetch(`/api/products/search?${qs}`, { signal: signal ? AbortSignal.any([signal, timeout]) : timeout, cache: "no-store" });
    const body = (await res.json().catch(() => null)) as { products?: CatalogueProduct[]; hasMore?: boolean; error?: { code: string } } | null;
    if (res.ok && body?.products) return { ok: true, products: body.products, hasMore: body.hasMore === true };
    if (res.status === 429) return { ok: false, message: "lookup.rateLimited", retry: true };
    if (res.status === 404) return { ok: true, products: [], hasMore: false };
    if (res.status === 503 && body?.error?.code === "not_configured") return { ok: false, message: "search.notConfigured", retry: false };
    return { ok: false, message: "search.failed", retry: true };
  } catch (e) {
    if (signal?.aborted) throw e; // the user (or a newer query) cancelled
    if (timeout.aborted) return { ok: false, message: "search.timeout", retry: true };
    return { ok: false, ...LOOKUP_ERROR.offline };
  }
}
