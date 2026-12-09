// Community alternative candidates (Open Food Facts v2 structured search — the only documented search; v3 has none).
// One request per category tag, India country tag, ≤ 2 requests per comparison; filtering and ranking are LOCAL
// (staging ignored remote nutrient filters — docs/open-food-facts.md). Coverage is reported exactly as fetched.
import { offGet, type OffConfig, type OffDeps, type OffFailure } from "./client";
import { mapSearchProduct, OffSearchZ } from "./mapper";
import { findAlternatives, basisDimension, type AlternativesResult, type Goal } from "@/nutrition/alternatives";
import type { CatalogueProduct } from "@/types/catalogue";
import type { NutrientRecord, QtyUnit } from "@/types/nutrition";

export const COUNTRY_TAG = "en:india";
const FIELDS =
  "code,product_name,brands,quantity,product_quantity,product_quantity_unit,serving_size,nutrition_data_per,nutriments,categories_tags,countries_tags,last_modified_t,ingredients_text";
const PAGE_SIZE = 50;

export type SearchPage = { kind: "ok"; count: number; products: unknown[]; retrievedAt: string; url: string };
export interface SearchCache {
  get(key: string): Promise<SearchPage | undefined>;
  set(key: string, v: SearchPage): Promise<void>;
}

export function searchPath(tag: string) {
  return `/api/v2/search?categories_tags=${encodeURIComponent(tag)}&countries_tags=${encodeURIComponent(COUNTRY_TAG)}&page_size=${PAGE_SIZE}&page=1&sort_by=popularity_key&fields=${FIELDS}`;
}

export function createCategorySearch(config: () => Partial<OffConfig>, deps: OffDeps, cache: SearchCache) {
  return async function searchCategory(tag: string): Promise<SearchPage | OffFailure | { kind: "unrecognised_schema" }> {
    const hit = await cache.get(tag).catch(() => undefined);
    if (hit) return hit;
    const path = searchPath(tag);
    const r = await offGet(config(), path, "search", deps);
    if (r.kind !== "ok") return r;
    const env = OffSearchZ.safeParse(r.body);
    if (!env.success) return { kind: "unrecognised_schema" };
    const page: SearchPage = { kind: "ok", count: env.data.count, products: env.data.products, retrievedAt: r.retrievedAt, url: path };
    await cache.set(tag, page).catch(() => undefined);
    return page;
  };
}

export interface Coverage {
  source: "open_food_facts";
  categoryTag: string;
  countryTag: string;
  /** OFF `count` for the exact query sent (category tag + India tag). NOT the number of products on the market. */
  totalMatchingRecords: number;
  fetched: number;
  /** Records with usable per-100 g/ml data, a pack size and the exact category + India tags, checked locally. */
  evaluated: number;
  eligible: number;
  /** Records left out because SANITY_V1 found them internally inconsistent (counted, never ranked). */
  suspicious: number;
  retrievedAt: string;
}

export type CompareOutcome =
  | { kind: "ok"; result: AlternativesResult; coverage: Coverage[]; basis: QtyUnit; categoryTag: string }
  | { kind: "no_category" }
  | { kind: "no_goal_value" }
  | OffFailure
  | { kind: "unrecognised_schema" };

/** Comparable portion = 100 of the original's own reference dimension (per 100 g ↔ g, per 100 ml ↔ ml). */
export function referenceDimension(nutrients: NutrientRecord[], goal: Goal): QtyUnit | null {
  const r = nutrients.find((n) => n.nutrientId === goal && n.declaredValue !== null && (n.basis === "per_100g" || n.basis === "per_100ml"));
  return r ? basisDimension(r) : null;
}

/**
 * Compare an OFF product against same-category, India-tagged community records (most specific tag first, then its
 * parent if fewer than 2 are eligible). Curated catalogue records in the same category join as their own group.
 */
export async function compareWithCommunity(
  original: { id: string; name: string | null; brand: string | null; variant: string | null; categoryTags: string[]; countriesTags?: string[]; nutrients: NutrientRecord[] },
  goal: Goal,
  curated: CatalogueProduct[],
  searchCategory: ReturnType<typeof createCategorySearch>,
): Promise<CompareOutcome> {
  // Only well-formed taxonomy tags (community records sometimes carry malformed ones such as "en:Cadbury").
  const tags = original.categoryTags.filter((t) => /^en:[a-z0-9-]+$/.test(t));
  if (!tags.length) return { kind: "no_category" };
  const dim = referenceDimension(original.nutrients, goal);
  if (!dim) return { kind: "no_goal_value" };
  const tries = [tags[tags.length - 1], tags[tags.length - 2]].filter(Boolean) as string[];
  const coverage: Coverage[] = [];
  let last: { result: AlternativesResult; tag: string } | null = null;
  for (const tag of tries) {
    const page = await searchCategory(tag);
    if (page.kind !== "ok") {
      if (last) break; // keep what we already have; never present a failed request as checked
      return page;
    }
    const mapped = page.products
      .map((p) => mapSearchProduct(p, page.retrievedAt))
      .filter((p): p is NonNullable<typeof p> => !!p && p.categoriesTags.includes(tag) && p.countriesTags.includes(COUNTRY_TAG))
      .map((p) => ({ ...p, category: tag }));
    const result = findAlternatives({
      original: { ...original, barcode: original.id.replace(/^off:/, ""), category: tag, isSample: false },
      catalogue: [...curated, ...mapped],
      goal,
      portion: { value: "100", unit: dim },
    });
    coverage.push({
      source: "open_food_facts",
      categoryTag: tag,
      countryTag: COUNTRY_TAG,
      totalMatchingRecords: page.count,
      fetched: page.products.length,
      evaluated: mapped.length,
      eligible: result.status === "ok" ? result.candidates.length : 0,
      suspicious: result.rejected.filter((r) => r.reason === "data_suspicious").length,
      retrievedAt: page.retrievedAt,
    });
    last = { result, tag };
    if (result.status === "ok" && result.candidates.length >= 2) break;
  }
  if (!last) return { kind: "no_category" };
  return { kind: "ok", result: last.result, coverage, basis: dim, categoryTag: last.tag };
}
