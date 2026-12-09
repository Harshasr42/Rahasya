// Multi-source product discovery (server side). One orchestrator, independent source adapters: adding a source never
// means rewriting a screen. Rules:
// - Every configured source is asked in parallel; one unavailable source never stops the others (own timeout each).
// - A barcode hit is a CANDIDATE, not an answer: each candidate is classified (src/products/classify.ts) against the
//   scan, and the result carries the verdict and why. A valid barcode is never proof that a product was identified.
// - A failed source is reported as failed, never as "not found"; "none" means every eligible source answered and none
//   matched. Candidates from different sources are compared, never merged.
// - Identity and nutrition are separate: each source says whether usable nutrition came with the record.
// - The caller's AbortSignal cancels the whole discovery (the user left); circuit breakers live in the adapters.
// - Two stages (Phase A2): stage 1 asks the local sources (curated catalogue, community records). When one of them
//   settles the scan (an EXACT match from a curated or community-agreed record with nutrition), stage-2 sources (Open
//   Food Facts) are not asked and are reported "skipped". Otherwise stage 2 runs and everything is resolved together.
// Pure: adapters are injected, so the whole workflow is unit-tested without network.
import type { IdentityVerdict, NutritionStatus, ProductCandidate, ProviderStatus } from "@/contracts/candidate";
import { alternateCodes, checkBarcode } from "./barcode";
import { resolveCandidates, type Group, type IdentityRequest } from "./classify";
import { canonicalGtin } from "./normalise";

export type SourceId = "rahasya_catalogue" | "rahasya_community" | "open_food_facts" | "store_master";

export type AttemptStatus = "found" | "not_found" | "unavailable" | "rate_limited" | "timeout" | "not_configured" | "skipped";
export interface Attempt {
  source: SourceId;
  code: string;
  status: AttemptStatus;
  ms: number;
}

/** What an adapter returns for ONE exact code. `T` is the source's own payload (it must expose its candidates). */
export type AdapterResult<T> =
  | { kind: "found"; payload: T; sourceRef: string | null; retrievedAt: string | null; cached: boolean }
  | { kind: "not_found" }
  | { kind: "unavailable" | "rate_limited" | "not_configured" };

export interface HasCandidates {
  candidates: ProductCandidate[];
  nutrition: NutritionStatus;
}

export interface SourceAdapter<T extends HasCandidates> {
  id: SourceId;
  /** Lower runs first when results compete; the curated catalogue outranks community data. */
  priority: number;
  /** Store-internal codes only make sense to the store master; GTINs to the product databases. */
  accepts: "gtin" | "store_internal";
  /** 1 = local (default), 2 = network sources asked only when stage 1 did not settle the scan. */
  stage?: 1 | 2;
  /** True when this source's record for `candidate` is authoritative enough to skip stage 2 (it still needs an exact verdict). */
  settles?(payload: T, candidate: ProductCandidate): boolean;
  lookup(code: string, signal: AbortSignal): Promise<AdapterResult<T>>;
}

/** One candidate with where it came from. `hit` is the source's whole payload (server side only). */
export interface Entry<T> {
  source: SourceId;
  /** The representation that matched (may differ from the scanned one only by zero-padding / UPC-E expansion). */
  matchedCode: string;
  candidate: ProductCandidate;
  nutrition: NutritionStatus;
  hit: T;
  sourceRef: string | null;
  retrievedAt: string | null;
  cached: boolean;
}

export interface ProviderOutcome {
  source: SourceId;
  status: ProviderStatus;
  ms: number;
}

interface Base {
  scannedCode: string;
  /** 14-digit canonical GTIN; null for store-internal codes. */
  canonicalCode: string | null;
  providers: ProviderOutcome[];
  attempts: Attempt[];
}

export type Discovery<T> =
  /** At least one candidate describes this scan. `verdict` says how sure we are; `groups[0]` is the best group. */
  | (Base & {
      kind: "found";
      verdict: Exclude<IdentityVerdict, "none">;
      reasons: string[];
      entries: Entry<T>[];
      /** Distinct products (a group = candidates that agree). Indices point into `entries`. */
      groups: Group[];
      /** Sources that failed while others answered: the result may be incomplete. */
      incomplete: SourceId[];
    })
  /** Every eligible source answered and none has this exact product: start the recovery flow. */
  | (Base & { kind: "none"; verdict: "none"; reasons: string[] })
  /** At least one source could not be asked and nothing matched: retry is meaningful, "not found" would be a lie. */
  | (Base & { kind: "unavailable"; rateLimited: boolean })
  | { kind: "bad_barcode"; scannedCode: string; reason: "bad_check_digit" | "invalid" }
  | { kind: "cancelled"; scannedCode: string };

export interface DiscoveryOptions {
  /** Per-source timeout. */
  timeoutMs?: number;
  /** Bound on alternate representations tried per source (the scanned code is always tried). */
  maxAlternates?: number;
  now?: () => number;
  /** The caller gave up (client disconnected): stop waiting, report "cancelled". */
  signal?: AbortSignal;
  /** Extra evidence about the product (label text, what the user typed) and the market to expect. */
  evidence?: Omit<IdentityRequest, "barcode">;
}

type Resolved = Required<Omit<DiscoveryOptions, "signal" | "evidence">> & Pick<DiscoveryOptions, "signal" | "evidence">;

async function withTimeout<T extends HasCandidates>(adapter: SourceAdapter<T>, code: string, o: Resolved): Promise<{ r: AdapterResult<T> | "timeout" | "cancelled"; ms: number }> {
  const t0 = o.now();
  if (o.signal?.aborted) return { r: "cancelled", ms: 0 };
  const ctrl = new AbortController();
  let timer: ReturnType<typeof setTimeout> | undefined;
  let onAbort: (() => void) | undefined;
  const guard = new Promise<"timeout" | "cancelled">((res) => {
    timer = setTimeout(() => {
      ctrl.abort();
      res("timeout");
    }, o.timeoutMs);
    if (o.signal) {
      onAbort = () => {
        ctrl.abort();
        res("cancelled");
      };
      o.signal.addEventListener("abort", onAbort, { once: true });
    }
  });
  try {
    const r = await Promise.race([adapter.lookup(code, ctrl.signal).catch((): AdapterResult<T> => ({ kind: "unavailable" })), guard]);
    return { r, ms: o.now() - t0 };
  } finally {
    clearTimeout(timer);
    if (onAbort) o.signal?.removeEventListener("abort", onAbort);
  }
}

/** Try one source with the scanned code, then (only on a clean "not found") its alternate representations. */
async function trySource<T extends HasCandidates>(adapter: SourceAdapter<T>, codes: string[], o: Resolved, attempts: Attempt[]) {
  for (const code of codes) {
    const { r, ms } = await withTimeout(adapter, code, o);
    if (r === "cancelled") return null;
    const status: AttemptStatus = r === "timeout" ? "timeout" : r.kind;
    attempts.push({ source: adapter.id, code, status, ms });
    if (r !== "timeout" && r.kind === "found") return { code, r };
    // A failing source is not asked again for the alternates: that would only spend its rate limit.
    if (status !== "not_found") return null;
  }
  return null;
}

function outcome(id: SourceId, attempts: Attempt[], found: number): ProviderOutcome {
  const mine = attempts.filter((a) => a.source === id);
  const ms = mine.reduce((s, a) => s + a.ms, 0);
  if (found > 1) return { source: id, status: "multiple", ms };
  if (found === 1) return { source: id, status: "match", ms };
  const last = mine[mine.length - 1]?.status;
  const status: ProviderStatus = last === "skipped" ? "skipped" : !last ? "not_configured" : last === "found" || last === "not_found" ? "no_match" : last;
  return { source: id, status, ms };
}

export async function discoverByBarcode<T extends HasCandidates>(raw: string, adapters: SourceAdapter<T>[], options: DiscoveryOptions = {}): Promise<Discovery<T>> {
  const opts: Resolved = { timeoutMs: 9000, maxAlternates: 2, now: Date.now, signal: options.signal, evidence: options.evidence, ...options };
  const check = checkBarcode(raw);
  if (check.kind === "bad_check_digit" || check.kind === "invalid")
    return { kind: "bad_barcode", scannedCode: check.code, reason: check.kind === "invalid" ? "invalid" : "bad_check_digit" };
  const scannedCode = check.code;
  const kind = check.kind === "gtin" ? "gtin" : "store_internal";
  const codes = kind === "gtin" ? alternateCodes(scannedCode).slice(0, 1 + opts.maxAlternates) : [scannedCode];
  const usable = adapters.filter((a) => a.accepts === kind).sort((a, b) => a.priority - b.priority);
  const attempts: Attempt[] = [];
  const base = (providers: ProviderOutcome[]): Base => ({ scannedCode, canonicalCode: canonicalGtin(scannedCode), providers, attempts });
  // e.g. a store-internal code with no store master connected: no database can know it, so go straight to recovery.
  if (!usable.length) return { kind: "none", verdict: "none", reasons: ["no_eligible_source"], ...base([]) };

  // Sources in one stage run in parallel; each is isolated (its own timeout and error handling).
  const entries: Entry<T>[] = [];
  const counts = new Map<SourceId, number>();
  const runStage = async (stage: SourceAdapter<T>[]) => {
    const results = await Promise.all(stage.map((a) => trySource(a, codes, opts, attempts).then((hit) => ({ a, hit }))));
    for (const { a, hit } of results) {
      if (!hit || hit.r.kind !== "found") continue;
      const f = hit.r;
      counts.set(a.id, f.payload.candidates.length);
      for (const candidate of f.payload.candidates)
        entries.push({ source: a.id, matchedCode: hit.code, candidate, nutrition: f.payload.nutrition, hit: f.payload, sourceRef: f.sourceRef, retrievedAt: f.retrievedAt, cached: f.cached });
    }
  };
  const evidence = { ...opts.evidence, barcode: scannedCode };
  const local = usable.filter((a) => (a.stage ?? 1) === 1);
  const network = usable.filter((a) => a.stage === 2);
  await runStage(local);
  if (opts.signal?.aborted) return { kind: "cancelled", scannedCode };
  let res = resolveCandidates(evidence, entries.map((e) => e.candidate));
  const settled =
    res.verdict === "exact" &&
    !!res.groups[0]?.members.some((i) => {
      const e = entries[i];
      const a = usable.find((x) => x.id === e.source);
      return e.nutrition !== "none" && !!a?.settles?.(e.hit, e.candidate);
    });
  if (settled) for (const a of network) attempts.push({ source: a.id, code: scannedCode, status: "skipped", ms: 0 });
  else if (network.length) {
    await runStage(network);
    if (opts.signal?.aborted) return { kind: "cancelled", scannedCode };
    res = resolveCandidates(evidence, entries.map((e) => e.candidate));
  }
  const providers = usable.map((a) => outcome(a.id, attempts, counts.get(a.id) ?? 0));
  const failed = attempts.filter((x) => x.status === "unavailable" || x.status === "timeout" || x.status === "rate_limited");
  const incomplete = [...new Set(failed.map((x) => x.source))];

  if (res.verdict !== "none" && res.groups.length) {
    return { kind: "found", verdict: res.verdict, reasons: res.reasons, entries, groups: res.groups, incomplete, ...base(providers) };
  }
  // "not_configured" sources are simply absent (e.g. no database in local dev); they do not block a clean "none".
  const answered = usable.some((a) => attempts.some((x) => x.source === a.id && (x.status === "not_found" || x.status === "found")));
  if (failed.length || !answered) return { kind: "unavailable", rateLimited: failed.some((x) => x.status === "rate_limited"), ...base(providers) };
  return { kind: "none", verdict: "none", reasons: res.reasons, ...base(providers) };
}
