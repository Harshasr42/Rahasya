"use client";
// Client calls to the public product endpoints (no sign-in needed). Network loss is reported as "offline", never as a
// successful or empty result.
import { apiUrl } from "./apiUrl";
import { hasSession, liveConfigured } from "./browser";
import { ProductCandidateZ, type ProductCandidate } from "@/contracts/candidate";
import type { CatalogueProduct } from "@/types/catalogue";
import { barcodeView, LOOKUP_ERROR, type BarcodeView } from "./productView";

const isOffline = () => typeof navigator !== "undefined" && navigator.onLine === false;

export async function lookupBarcodeClient(code: string, signal?: AbortSignal): Promise<BarcodeView> {
  if (isOffline()) return { k: "error", ...LOOKUP_ERROR.offline };
  try {
    const res = await fetch(apiUrl(`/api/products/barcode/${encodeURIComponent(code)}`), { signal, cache: "no-store" });
    return barcodeView(res.status, await res.json().catch(() => null));
  } catch (e) {
    if ((e as Error).name === "AbortError") throw e;
    return { k: "error", ...LOOKUP_ERROR.offline };
  }
}

/**
 * The public catalogue (GET, no parameters). Callers must not make the call depend on family data: the request carries
 * nothing, and its timing must not reveal anything either (the Family tab calls it every time it opens).
 */
export async function loadCatalogueClient(signal?: AbortSignal): Promise<{ k: "ok"; products: CatalogueProduct[] } | { k: "error"; reason: "offline" | "failed" | "signed_out" }> {
  if (isOffline()) return { k: "error", reason: "offline" };
  try {
    // The route needs a session (lib/server); without one there is nothing to ask, and that is not a failure.
    if (!liveConfigured() || !(await hasSession())) return { k: "error", reason: "signed_out" };
    const res = await fetch(apiUrl("/api/catalogue"), { signal });
    const body = (await res.json().catch(() => null)) as { products?: unknown } | null;
    if (!res.ok || !Array.isArray(body?.products)) {
      console.warn("catalogue: load failed", res.status);
      return { k: "error", reason: "failed" };
    }
    return { k: "ok", products: body.products as CatalogueProduct[] };
  } catch (e) {
    if ((e as Error).name === "AbortError") throw e;
    return { k: "error", reason: "offline" };
  }
}

/** Search learning: tell the server which result was opened for this query (it keeps only the words both share). */
export function recordPick(q: string, id: string): void {
  if (isOffline()) return;
  void fetch(apiUrl("/api/search/pick"), { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ q, id }), keepalive: true, cache: "no-store" }).catch(() => undefined);
}

export interface SearchMatch {
  id: string;
  quality: "exact" | "prefix" | "compact" | "fuzzy";
  /** Compared with a pack size typed in the query; null when none was typed. */
  pack: "same" | "different" | "unknown" | null;
}
export type SearchResult =
  /** hasMore: the server found more matches than it returned (explicit, not guessed from the count).
   *  `barcode`: the query was a valid barcode (use the barcode lookup); `badBarcode`: digits that cannot be a barcode. */
  | { ok: true; products: CatalogueProduct[]; hasMore: boolean; matches?: SearchMatch[]; packRequested?: string | null; barcode?: string; badBarcode?: "bad_check_digit" | "invalid"; needsName?: boolean }
  | { ok: false; message: string; retry: boolean };

export const SEARCH_TIMEOUT_MS = 8000;

/** Catalogue search. A user cancel rejects with AbortError; a slow server is reported as a retryable timeout. */
export async function searchCatalogue(params: { q: string } | { id: string }, signal?: AbortSignal, timeoutMs = SEARCH_TIMEOUT_MS): Promise<SearchResult> {
  if (isOffline()) return { ok: false, ...LOOKUP_ERROR.offline };
  const qs = "q" in params ? `q=${encodeURIComponent(params.q)}` : `id=${encodeURIComponent(params.id)}`;
  const timeout = AbortSignal.timeout(timeoutMs);
  try {
    const res = await fetch(apiUrl(`/api/products/search?${qs}`), { signal: signal ? AbortSignal.any([signal, timeout]) : timeout, cache: "no-store" });
    const body = (await res.json().catch(() => null)) as
      | { products?: CatalogueProduct[]; hasMore?: boolean; matches?: SearchMatch[]; packRequested?: string | null; barcode?: string; badBarcode?: "bad_check_digit" | "invalid"; needsName?: boolean; error?: { code: string } }
      | null;
    if (res.ok && body?.products)
      return { ok: true, products: body.products, hasMore: body.hasMore === true, matches: body.matches, packRequested: body.packRequested, barcode: body.barcode, badBarcode: body.badBarcode, needsName: body.needsName };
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

export type ExternalSearchResult = { ok: true; candidates: ProductCandidate[] } | { ok: false; message: string; retry: boolean };

/** "Search more sources": ONE explicit request per button press (never per keystroke). Candidates are validated here. */
export async function searchExternal(q: string, signal?: AbortSignal, timeoutMs = 12_000): Promise<ExternalSearchResult> {
  if (isOffline()) return { ok: false, ...LOOKUP_ERROR.offline };
  const timeout = AbortSignal.timeout(timeoutMs);
  try {
    const res = await fetch(apiUrl(`/api/products/search/external?q=${encodeURIComponent(q)}`), { signal: signal ? AbortSignal.any([signal, timeout]) : timeout, cache: "no-store" });
    const body = (await res.json().catch(() => null)) as { candidates?: unknown[]; error?: { code: string } } | null;
    if (res.ok && Array.isArray(body?.candidates)) {
      const ok = body.candidates.map((c) => ProductCandidateZ.safeParse(c)).filter((r) => r.success).map((r) => r.data);
      // Candidates that fail validation are never shown; if none survive from a non-empty answer, it is an error, not "no results".
      if (body.candidates.length && !ok.length) return { ok: false, message: "lookup.unrecognised", retry: false };
      return { ok: true, candidates: ok };
    }
    if (res.status === 429) return { ok: false, message: "lookup.rateLimited", retry: true };
    if (res.status === 503 && body?.error?.code === "not_configured") return { ok: false, message: "search.externalNotConfigured", retry: false };
    return { ok: false, message: "search.externalFailed", retry: true };
  } catch (e) {
    if (signal?.aborted) throw e;
    if (timeout.aborted) return { ok: false, message: "search.timeout", retry: true };
    return { ok: false, ...LOOKUP_ERROR.offline };
  }
}
