// Open Food Facts free-text search via Search-a-licious (https://search.openfoodfacts.org) — OPTIONAL and only ever
// run from an explicit user action ("Search more sources"), never per keystroke. Probed 2026-12-06: it returns Indian
// Parle-G / Maggi records, ignores nothing we send, but gives no country field and matched nothing for a Kannada query.
// Its production rate limit is not documented, so it shares OFF's conservative 8/min search budget.
// Results are CANDIDATES: they never identify anything by themselves; choosing one runs the barcode discovery.
import { z } from "zod";
import { ProductCandidateZ, type ProductCandidate } from "@/contracts/candidate";
import { checkBarcode } from "@/products/barcode";
import { cleanBrand, canonicalGtin, normalizeText, parsePack } from "@/products/normalise";
import { dedupe, lru, offGet, type OffConfig, type OffDeps, type OffFailure } from "./client";

export const SAL_BASE_URL = "https://search.openfoodfacts.org";
const FIELDS = "code,product_name,brands,quantity,image_front_small_url";
const PAGE_SIZE = 12;
const SHOW = 10;
const TTL_MS = 6 * 3_600_000;

const str = z.string().optional().nullable();
const HitZ = z.object({
  code: z.string().regex(/^\d{8,14}$/),
  product_name: str,
  brands: z.union([z.string(), z.array(z.string())]).optional().nullable(),
  quantity: str,
  image_front_small_url: str,
});
const EnvelopeZ = z.object({ hits: z.array(z.unknown()) });

const clean = (s: string | null | undefined, max: number) => {
  const t = s?.replace(/\s+/g, " ").trim();
  return t ? t.slice(0, max) : null;
};

export function mapSearchHit(raw: unknown, retrievedAt: string): ProductCandidate | null {
  const h = HitZ.safeParse(raw);
  if (!h.success) return null;
  const p = h.data;
  if (checkBarcode(p.code).kind !== "gtin") return null; // a code we could not look up afterwards is no use as a candidate
  const brand = cleanBrand(Array.isArray(p.brands) ? p.brands[0] : p.brands);
  const pack = parsePack(p.quantity);
  const parsed = ProductCandidateZ.safeParse({
    source: "off_search",
    sourceId: p.code,
    sourceUrl: `https://world.openfoodfacts.org/product/${p.code}`,
    retrievedAt,
    barcode: p.code,
    brand: clean(brand, 120),
    name: clean(p.product_name, 200),
    variant: null,
    packQty: pack.qty,
    packUnit: pack.unit,
    packCount: pack.count,
    packText: clean(p.quantity, 60),
    manufacturer: null,
    market: "UNKNOWN", // the search index returns no country: none is claimed
    countriesTags: [],
    categoryTags: [],
    imageUrl: ProductCandidateZ.shape.imageUrl.safeParse(p.image_front_small_url ?? null).success ? (p.image_front_small_url ?? null) : null,
    isSample: false,
    evidence: "community",
  });
  return parsed.success ? parsed.data : null;
}

export type TextSearchResult = { kind: "ok"; candidates: ProductCandidate[]; retrievedAt: string; cached: boolean } | { kind: "unrecognised" } | Exclude<OffFailure, { kind: "not_found" }>;

export function createTextSearch(config: () => Partial<OffConfig>, deps: OffDeps, now: () => number = Date.now) {
  const once = dedupe<TextSearchResult>();
  const mem = lru<{ candidates: ProductCandidate[]; retrievedAt: string }>(100);
  return async function searchText(query: string): Promise<TextSearchResult> {
    const q = normalizeText(query);
    if ([...q].length < 3 || [...q].length > 60) return { kind: "ok", candidates: [], retrievedAt: deps.now().toISOString(), cached: false };
    const hit = mem.get(q, now());
    if (hit) return { kind: "ok", ...hit, cached: true };
    return once(q, async () => {
      const path = `/search?q=${encodeURIComponent(q)}&page_size=${PAGE_SIZE}&fields=${FIELDS}`;
      const r = await offGet({ ...config(), baseUrl: SAL_BASE_URL }, path, "search", deps);
      if (r.kind === "not_found") return { kind: "ok", candidates: [], retrievedAt: deps.now().toISOString(), cached: false };
      if (r.kind !== "ok") return r;
      const env = EnvelopeZ.safeParse(r.body);
      if (!env.success || r.status >= 400) return { kind: "unrecognised" };
      const seen = new Set<string>();
      const candidates: ProductCandidate[] = [];
      for (const raw of env.data.hits) {
        const c = mapSearchHit(raw, r.retrievedAt);
        const key = c?.barcode ? canonicalGtin(c.barcode) : null;
        if (!c || !key || seen.has(key)) continue;
        seen.add(key);
        candidates.push(c);
        if (candidates.length >= SHOW) break;
      }
      mem.set(q, { candidates, retrievedAt: r.retrievedAt }, TTL_MS, now()); // only successes are cached
      return { kind: "ok", candidates, retrievedAt: r.retrievedAt, cached: false };
    });
  };
}
