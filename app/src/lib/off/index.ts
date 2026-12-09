// Server wiring for Open Food Facts: env config, shared-IP budget, cache (memory + external_product_cache table).
import "server-only";
import { hitIp, serviceClient } from "@/lib/server";
import pkg from "../../../package.json";
import { createFeatureAllow, lru, memoryBudget, OFF_BUDGET_PER_MIN, OFF_FEATURE_SEARCH_PER_MIN, type OffBudget, type OffConfig } from "./client";
import { createBarcodeLookup, type LookupCache } from "./lookup";
import { createCategorySearch, type SearchPage } from "./candidates";
import { createTextSearch, type TextSearchResult } from "./textSearch";
import { normalizeText } from "@/products/normalise";
import { OFF_API_VERSION } from "./mapper";

/** Product records are refreshed after 60 days; a failed refresh serves the old one with its fetched date. */
const TTL_MS = { ok: 60 * 86_400_000, not_found: 86_400_000 } as const;

export const offConfig = (): Partial<OffConfig> => ({
  baseUrl: process.env.OFF_BASE_URL || "https://world.openfoodfacts.net",
  contactEmail: process.env.OFF_CONTACT_EMAIL ?? "",
  appVersion: pkg.version,
});

const local = memoryBudget();
/** In-process budget first; then the shared DB budget (all server instances share one egress IP budget). */
async function allow(b: OffBudget): Promise<boolean> {
  if (!local(b)) return false;
  try {
    return await hitIp("server", `off:${b}`, 60, OFF_BUDGET_PER_MIN[b]);
  } catch {
    return false; // shared limiter unavailable → fail closed (reported as rate_limited, never as success)
  }
}

const mem = lru<Awaited<ReturnType<LookupCache["get"]>>>(500);
const cache: LookupCache = {
  async get(key) {
    const m = mem.get(key);
    if (m) return m;
    const db = serviceClient();
    if (!db) return undefined;
    const r = await db.from("external_product_cache").select("payload,retrieved_at").eq("source", "open_food_facts").eq("key", key).maybeSingle();
    if (r.error || !r.data) return undefined; // includes "table not yet migrated"
    const p = r.data.payload as NonNullable<Awaited<ReturnType<LookupCache["get"]>>>;
    const age = Date.now() - new Date(r.data.retrieved_at as string).getTime();
    if (age > (p.kind === "not_found" ? TTL_MS.not_found : TTL_MS.ok)) return undefined;
    mem.set(key, p, p.kind === "not_found" ? TTL_MS.not_found : TTL_MS.ok);
    return p;
  },
  async getStale(key) {
    const db = serviceClient();
    if (!db) return undefined;
    const r = await db.from("external_product_cache").select("payload").eq("source", "open_food_facts").eq("key", key).maybeSingle();
    const p = r.data?.payload as Awaited<ReturnType<LookupCache["get"]>> | undefined;
    return !r.error && p && p.kind !== "not_found" ? p : undefined;
  },
  async set(key, value, retrievedAt) {
    mem.set(key, value, value.kind === "not_found" ? TTL_MS.not_found : TTL_MS.ok);
    const db = serviceClient();
    if (!db) return;
    const row = {
      source: "open_food_facts",
      key,
      payload: value,
      api_version: OFF_API_VERSION,
      retrieved_at: retrievedAt ?? new Date().toISOString(),
      source_last_modified: value.kind !== "not_found" ? (value.data?.product.sourceLastModified ?? null) : null,
    };
    const product = value.kind !== "not_found" ? value.data?.product : null;
    // 0007 adds provenance columns (licence ODbL-1.0 by default); before it is applied they don't exist yet.
    let r = await db.from("external_product_cache").upsert({ ...row, barcode: /^\d{8,14}$/.test(key) ? key : null, name: product?.name?.slice(0, 200) ?? null, brand: product?.brand?.slice(0, 120) ?? null });
    if (r.error && (r.error.code === "PGRST204" || r.error.code === "42703")) r = await db.from("external_product_cache").upsert(row);
    if (r.error) console.error(JSON.stringify({ route: "off_cache", error: r.error.code ?? "db" })); // no payload in logs
  },
};

export const lookupBarcode = createBarcodeLookup(offConfig, {
  fetch: (...a) => fetch(...a),
  sleep: (ms) => new Promise((r) => setTimeout(r, ms)),
  now: () => new Date(),
  allow,
  random: Math.random,
}, cache);

// Category search pages: memory (6 h) + external_product_cache (key "search:<tag>"), failures never cached.
const SEARCH_TTL = 6 * 3_600_000;
const searchMem = lru<SearchPage>(100);
export const searchCategory = createCategorySearch(offConfig, {
  fetch: (...a) => fetch(...a),
  sleep: (ms) => new Promise((r) => setTimeout(r, ms)),
  now: () => new Date(),
  allow,
  random: Math.random,
}, {
  async get(tag) {
    const m = searchMem.get(tag);
    if (m) return m;
    const db = serviceClient();
    if (!db) return undefined;
    const r = await db.from("external_product_cache").select("payload,retrieved_at").eq("source", "open_food_facts").eq("key", `search:${tag}`).maybeSingle();
    if (r.error || !r.data || Date.now() - new Date(r.data.retrieved_at as string).getTime() > SEARCH_TTL) return undefined;
    searchMem.set(tag, r.data.payload as SearchPage, SEARCH_TTL);
    return r.data.payload as SearchPage;
  },
  async set(tag, v) {
    searchMem.set(tag, v, SEARCH_TTL);
    const db = serviceClient();
    if (!db) return;
    const r = await db.from("external_product_cache").upsert({ source: "open_food_facts", key: `search:${tag}`.slice(0, 400), payload: v, api_version: "v2-search", retrieved_at: v.retrievedAt });
    if (r.error) console.error(JSON.stringify({ route: "off_search_cache", error: r.error.code ?? "db" }));
  },
});

/** Explicit "Search more sources" (Search-a-licious): memory-cached, shares the OFF search budget. */
export const searchText = createTextSearch(offConfig, {
  fetch: (...a) => fetch(...a),
  sleep: (ms) => new Promise((r) => setTimeout(r, ms)),
  now: () => new Date(),
  allow,
  random: Math.random,
});

/** Retail's own OFF search budget: at most 3 of the provider-wide 8 per minute (see createFeatureAllow). */
const retailAllow = createFeatureAllow({
  cap: OFF_FEATURE_SEARCH_PER_MIN.retail,
  shared: (cap) => hitIp("server", "off:search:retail", 60, cap),
  provider: allow,
});
export const allowFeature = (feature: "retail", budget: OffBudget) => (feature === "retail" ? retailAllow(budget) : Promise.resolve(false));

const searchTextRetailLive = createTextSearch(offConfig, {
  fetch: (...a) => fetch(...a),
  sleep: (ms) => new Promise((r) => setTimeout(r, ms)),
  now: () => new Date(),
  allow: (b) => allowFeature("retail", b),
  random: Math.random,
});
type TextOk = Extract<TextSearchResult, { kind: "ok" }>;
/** Bill-line text search: memory LRU (inside createTextSearch) + external_product_cache "text:<query>" for 6 h; failures never cached. */
export async function searchTextRetail(query: string): Promise<TextSearchResult> {
  const key = `text:${normalizeText(query)}`.slice(0, 400);
  const db = serviceClient();
  if (db) {
    const r = await db.from("external_product_cache").select("payload,retrieved_at").eq("source", "open_food_facts").eq("key", key).maybeSingle();
    if (!r.error && r.data && Date.now() - new Date(r.data.retrieved_at as string).getTime() <= SEARCH_TTL) return { ...(r.data.payload as TextOk), cached: true };
  }
  const res = await searchTextRetailLive(query);
  if (res.kind === "ok" && !res.cached && db) {
    const w = await db.from("external_product_cache").upsert({ source: "open_food_facts", key, payload: { kind: "ok", candidates: res.candidates, retrievedAt: res.retrievedAt }, api_version: "sal-text", retrieved_at: res.retrievedAt });
    if (w.error) console.error(JSON.stringify({ route: "off_text_cache", error: w.error.code ?? "db" }));
  }
  return res;
}
