// Multi-source product discovery (server side). One orchestrator, independent source adapters: adding a source never
// means rewriting a screen. Rules:
// - Search every configured source; one unavailable source never stops the others (each has its own timeout).
// - Exact identity only: a barcode match (including its alternate representations: same GTIN) is "exact_barcode";
//   nothing is ever chosen by name similarity, and values from different products are never merged.
// - A failed source is reported as failed, never as "not found"; "none" means every source answered and none matched.
// - No source invents values; missing fields stay missing (each adapter maps with the strict project mappers).
// Pure: adapters are injected, so the whole workflow is unit-tested without network.
import { alternateCodes, checkBarcode } from "./barcode";

export type SourceId = "rahasya_catalogue" | "open_food_facts" | "store_master";

/** How sure we are that the record is the product in the user's hand. */
export type MatchState =
  | "exact_barcode"
  | "exact_variant"
  | "probable"
  | "partial"
  | "generic_reference"
  | "none";

export type AttemptStatus = "found" | "not_found" | "unavailable" | "rate_limited" | "timeout" | "not_configured" | "skipped";
export interface Attempt {
  source: SourceId;
  code: string;
  status: AttemptStatus;
  ms: number;
}

/** What an adapter returns for ONE exact code. `T` is the source's own (already strictly mapped) payload. */
export type AdapterResult<T> =
  | { kind: "found"; payload: T; sourceRef: string | null; retrievedAt: string | null; cached: boolean }
  | { kind: "not_found" }
  | { kind: "unavailable" | "rate_limited" | "not_configured" };

export interface SourceAdapter<T> {
  id: SourceId;
  /** Lower runs first when results compete; the curated catalogue outranks community data. */
  priority: number;
  /** Store-internal codes only make sense to the store master; GTINs to the product databases. */
  accepts: "gtin" | "store_internal";
  lookup(code: string, signal: AbortSignal): Promise<AdapterResult<T>>;
}

export type Discovery<T> =
  | {
      kind: "found";
      match: "exact_barcode";
      source: SourceId;
      /** The representation that matched (may differ from the scanned one only by zero-padding / UPC-E expansion). */
      matchedCode: string;
      scannedCode: string;
      payload: T;
      sourceRef: string | null;
      retrievedAt: string | null;
      cached: boolean;
      /** Other sources that ALSO matched the same code: kept separate, never merged (conflicts are shown, not averaged). */
      alsoFoundIn: SourceId[];
      attempts: Attempt[];
    }
  /** Every source answered and none has this exact product: start the recovery flow. */
  | { kind: "none"; match: "none"; scannedCode: string; attempts: Attempt[] }
  /** At least one source could not be asked and none matched: retry is meaningful, "not found" would be a lie. */
  | { kind: "unavailable"; match: "none"; scannedCode: string; attempts: Attempt[]; rateLimited: boolean }
  | { kind: "bad_barcode"; scannedCode: string; reason: "bad_check_digit" | "invalid" };

export interface DiscoveryOptions {
  /** Per-source timeout. */
  timeoutMs?: number;
  /** Bound on alternate representations tried per source (the scanned code is always tried). */
  maxAlternates?: number;
  now?: () => number;
}

async function withTimeout<T>(adapter: SourceAdapter<T>, code: string, ms: number, now: () => number): Promise<{ r: AdapterResult<T> | "timeout"; ms: number }> {
  const t0 = now();
  const ctrl = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<"timeout">((res) => {
    timer = setTimeout(() => {
      ctrl.abort();
      res("timeout");
    }, ms);
  });
  try {
    const r = await Promise.race([adapter.lookup(code, ctrl.signal).catch((): AdapterResult<T> => ({ kind: "unavailable" })), timeout]);
    return { r, ms: now() - t0 };
  } finally {
    clearTimeout(timer);
  }
}

/** Try one source with the scanned code, then (only on a clean "not found") its alternate representations. */
async function trySource<T>(adapter: SourceAdapter<T>, codes: string[], opts: Required<DiscoveryOptions>, attempts: Attempt[]) {
  for (const code of codes) {
    const { r, ms } = await withTimeout(adapter, code, opts.timeoutMs, opts.now);
    const status: AttemptStatus = r === "timeout" ? "timeout" : r.kind;
    attempts.push({ source: adapter.id, code, status, ms });
    if (r !== "timeout" && r.kind === "found") return { code, r };
    // A failing source is not asked again for the alternates: that would only spend its rate limit.
    if (status !== "not_found") return null;
  }
  return null;
}

export async function discoverByBarcode<T>(raw: string, adapters: SourceAdapter<T>[], options: DiscoveryOptions = {}): Promise<Discovery<T>> {
  const opts: Required<DiscoveryOptions> = { timeoutMs: 9000, maxAlternates: 2, now: Date.now, ...options };
  const check = checkBarcode(raw);
  if (check.kind === "bad_check_digit" || check.kind === "invalid")
    return { kind: "bad_barcode", scannedCode: check.code, reason: check.kind === "invalid" ? "invalid" : "bad_check_digit" };
  const scannedCode = check.code;
  const kind = check.kind === "gtin" ? "gtin" : "store_internal";
  const codes = kind === "gtin" ? alternateCodes(scannedCode).slice(0, 1 + opts.maxAlternates) : [scannedCode];
  const usable = adapters.filter((a) => a.accepts === kind).sort((a, b) => a.priority - b.priority);
  const attempts: Attempt[] = [];
  // e.g. a store-internal code with no store master connected: no database can know it, so go straight to recovery.
  if (!usable.length) return { kind: "none", match: "none", scannedCode, attempts };

  // Sources run in parallel; each is isolated (its own timeout and error handling).
  const results = await Promise.all(usable.map((a) => trySource(a, codes, opts, attempts).then((hit) => ({ a, hit }))));
  const found = results.filter((x) => x.hit);
  if (found.length) {
    const best = found[0]; // already in priority order
    const r = best.hit!.r as Extract<AdapterResult<T>, { kind: "found" }>;
    return {
      kind: "found",
      match: "exact_barcode",
      source: best.a.id,
      matchedCode: best.hit!.code,
      scannedCode,
      payload: r.payload,
      sourceRef: r.sourceRef,
      retrievedAt: r.retrievedAt,
      cached: r.cached,
      alsoFoundIn: found.slice(1).map((x) => x.a.id),
      attempts,
    };
  }
  const failed = attempts.filter((x) => x.status === "unavailable" || x.status === "timeout" || x.status === "rate_limited");
  // "not_configured" sources are simply absent (e.g. no database in local dev); they do not block a clean "none".
  const answered = usable.some((a) => attempts.some((x) => x.source === a.id && x.status === "not_found"));
  if (failed.length || !answered) return { kind: "unavailable", match: "none", scannedCode, attempts, rateLimited: failed.some((x) => x.status === "rate_limited") };
  return { kind: "none", match: "none", scannedCode, attempts };
}
