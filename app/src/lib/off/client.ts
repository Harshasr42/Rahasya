// Open Food Facts HTTP client core — pure and injectable (server wiring lives in ./index.ts).
// Docs read 2026-12-05 (see docs/open-food-facts.md): product READ = v3.6; search = v2 only; full-text search is not
// offered; limits 15 product reads/min/IP and 10 searches/min/IP; HTTP 503 = global overload regardless of IP.
// Required User-Agent: "AppName/Version (ContactEmail)". OFF data is community data, never ground truth.

export type OffBudget = "product" | "search";

export type OffFailure =
  | { kind: "not_configured" }
  | { kind: "not_found" }
  /** HTTP 429 from OFF, or RAHASYA's own app-wide budget is exhausted. */
  | { kind: "rate_limited" }
  /** HTTP 503: OFF is overloaded/unavailable globally — not the user's limit. */
  | { kind: "service_unavailable" }
  /** Timeout, network error, other 5xx after bounded retries, or an unparseable body. */
  | { kind: "unavailable" };

export type OffResponse = { kind: "ok"; status: number; body: unknown; retrievedAt: string } | OffFailure;

export interface OffDeps {
  fetch: typeof fetch;
  sleep: (ms: number) => Promise<void>;
  now: () => Date;
  /** App-wide budget check, shared across instances (returns false when exhausted). */
  allow: (budget: OffBudget) => Promise<boolean>;
  random: () => number;
}

export interface OffConfig {
  baseUrl: string;
  contactEmail: string;
  appVersion: string;
  /** Staging (world.openfoodfacts.net) requires the documented basic auth off:off. */
  timeoutMs?: number;
  maxRetries?: number;
}

/** App-wide budgets kept under the documented per-IP limits (15 / 10 per minute): server requests share one IP. */
export const OFF_BUDGET_PER_MIN: Record<OffBudget, number> = { product: 12, search: 8 };

export const userAgent = (c: Pick<OffConfig, "appVersion" | "contactEmail">) => `RAHASYA/${c.appVersion} (${c.contactEmail})`;

export function configured(c: Partial<OffConfig>): c is OffConfig {
  return Boolean(c.baseUrl && c.contactEmail && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(c.contactEmail) && c.appVersion);
}

function headers(c: OffConfig): Headers {
  const h = new Headers({ "User-Agent": userAgent(c), Accept: "application/json" });
  if (new URL(c.baseUrl).hostname.endsWith("openfoodfacts.net")) h.set("Authorization", `Basic ${btoa("off:off")}`);
  return h;
}

/**
 * GET with timeout and bounded retries (exponential backoff + jitter) on timeout/network/5xx-other-than-503 only.
 * 429 → rate_limited, 503 → service_unavailable: never retried. The budget is checked before every attempt.
 */
export async function offGet(c: Partial<OffConfig>, path: string, budget: OffBudget, deps: OffDeps): Promise<OffResponse> {
  if (!configured(c)) return { kind: "not_configured" };
  const maxRetries = c.maxRetries ?? 2;
  const url = new URL(path, c.baseUrl).toString();
  for (let attempt = 0; ; attempt++) {
    if (!(await deps.allow(budget))) return { kind: "rate_limited" };
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), c.timeoutMs ?? 8000);
    let retryable = false;
    try {
      const res = await deps.fetch(url, { headers: headers(c), signal: ctrl.signal, cache: "no-store" });
      if (res.status === 429) return { kind: "rate_limited" };
      if (res.status === 503) return { kind: "service_unavailable" };
      if (res.status === 404) return { kind: "not_found" };
      if (res.status >= 500) retryable = true;
      else {
        const body = await res.json().catch(() => undefined);
        if (body === undefined) return { kind: "unavailable" };
        return { kind: "ok", status: res.status, body, retrievedAt: deps.now().toISOString() };
      }
    } catch {
      retryable = true; // timeout (abort) or network error
    } finally {
      clearTimeout(timer);
    }
    if (!retryable || attempt >= maxRetries) return { kind: "unavailable" };
    await deps.sleep(Math.round(400 * 2 ** attempt * (1 + deps.random() * 0.5)));
  }
}

/** In-process sliding-window budget (first line; a shared DB budget is layered on in ./index.ts). */
export function memoryBudget(now: () => number = Date.now, limits: Record<OffBudget, number> = OFF_BUDGET_PER_MIN) {
  const hits: Record<OffBudget, number[]> = { product: [], search: [] };
  return (budget: OffBudget): boolean => {
    const t = now();
    hits[budget] = hits[budget].filter((x) => t - x < 60_000);
    if (hits[budget].length >= limits[budget]) return false;
    hits[budget].push(t);
    return true;
  };
}

/** Per-feature OFF search caps, carved out of the provider-wide budget: Retail may use at most 3 of the 8 search
 *  slots a minute, so at least 5 stay for the Search screen and the other callers. */
export const OFF_FEATURE_SEARCH_PER_MIN = { retail: 3 } as const;

/**
 * Budget for one feature: its own cap first (in-process window, then the shared cross-instance counter), and only then
 * the provider-wide budget. A request refused by the feature cap never touches the provider counter. Retail only
 * searches; any other budget is refused.
 */
export function createFeatureAllow(opts: { cap: number; shared: (cap: number) => Promise<boolean>; provider: (b: OffBudget) => Promise<boolean>; now?: () => number }) {
  const local = memoryBudget(opts.now, { product: 0, search: opts.cap });
  return async (budget: OffBudget): Promise<boolean> => {
    if (budget !== "search" || !local(budget)) return false;
    try {
      if (!(await opts.shared(opts.cap))) return false;
    } catch {
      return false; // shared limiter unavailable → fail closed
    }
    return opts.provider(budget);
  };
}

/** Concurrent callers for the same key share one in-flight promise (request deduplication). */
export function dedupe<T>() {
  const inflight = new Map<string, Promise<T>>();
  return (key: string, run: () => Promise<T>): Promise<T> => {
    const existing = inflight.get(key);
    if (existing) return existing;
    const p = run().finally(() => inflight.delete(key));
    inflight.set(key, p);
    return p;
  };
}

/** Small TTL LRU. Only successful / not_found results are ever stored by callers — failures never are. */
export function lru<T>(max = 500) {
  const m = new Map<string, { v: T; exp: number }>();
  return {
    get(k: string, now = Date.now()): T | undefined {
      const e = m.get(k);
      if (!e) return undefined;
      if (e.exp < now) {
        m.delete(k);
        return undefined;
      }
      m.delete(k);
      m.set(k, e);
      return e.v;
    },
    set(k: string, v: T, ttlMs: number, now = Date.now()) {
      m.delete(k);
      m.set(k, { v, exp: now + ttlMs });
      if (m.size > max) m.delete(m.keys().next().value as string);
    },
  };
}

/** User-facing message keys — a 503 is never described as the user's own limit. */
export const OFF_MESSAGE: Record<OffFailure["kind"], string> = {
  not_configured: "lookup.notConfigured",
  not_found: "lookup.notFound",
  rate_limited: "lookup.rateLimited",
  service_unavailable: "lookup.serviceUnavailable",
  unavailable: "lookup.unavailable",
};
