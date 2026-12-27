// Joins what the layers found into one product, field by field. Rules:
// - A value is only ever FILLED IN, never replaced: the best origin that states it wins (schema.ts ORIGINS).
// - A source that disagrees on what both state may not fill gaps: it may describe another product.
// - Another pack size or a web listing must match on at least two shared values. An estimate never mixes with label values.
// - Every allergen any source names is kept. "Nothing found" needs a trusted ingredient list of this very product.
// - The result is built per request and never stored, so Open Food Facts data is not mixed into RAHASYA's own records.
import { MARKER_CLASSES, FLAVOUR_TERMS, PALM_TERMS } from "@/data/refs/processingMarkers";
import { allergenAlerts, decodeIngredients, hits, labelParts, splitIngredients } from "@/nutrition/labelIntel";
import { compareNutrient } from "@/nutrition/labelVerify";
import type { ProductInfo } from "@/contracts";
import type { NutrientId, NutrientRecord } from "@/types/nutrition";
import { BADGE, FIELD_OF, gs1Prefix, ORIGINS, type Origin, type ProductNutritionPayload, type SourceLayer } from "./schema";
import { per100Ranges, per100Values } from "./validator";

type Facts = Partial<Pick<ProductInfo, "name" | "brand" | "variant" | "netQty" | "netUnit" | "servingQty" | "servingUnit" | "category" | "fssaiLicence">>;

/** What one layer found, exactly as that source states it. */
export interface LayerResult {
  layer: SourceLayer;
  origin: Origin;
  product: Facts;
  nutrients: NutrientRecord[];
  /** Ingredient list with the label's own allergen statements (alertText). */
  ingredients: string | null;
  allergenTags?: string[];
  tracesTags?: string[];
  /** Different people who read the same values (origin "matched_people"). */
  people?: number;
  /** The pack the values belong to, e.g. "120 g" (origin "other_pack"). */
  fromPack?: string;
  /** Pages the values were read from (origin "web"); shown with them. */
  links?: { title: string; url: string }[];
}
type From = { layer: SourceLayer; origin: Origin };

export interface Merged {
  product: Facts;
  nutrients: NutrientRecord[];
  sources: Partial<Record<NutrientId, From>>;
  /** The best source that has nutrition; null when none has. */
  base: LayerResult | null;
  ingredients: ({ text: string } & From) | null;
  /** Every source's words and tags together: they may warn. */
  warn: { ingredients: string | null; allergenTags: string[]; tracesTags: string[] };
  /** Whether finding no allergen in `warn` may be read as "nothing found". */
  clears: boolean;
  /** Sources kept out of the gaps because they disagree, with the nutrients that differ (empty: too little in common). */
  refused: { origin: Origin; nutrients: NutrientId[] }[];
  /** Set when any value shown comes from another pack size. */
  fromPack: string | null;
  links: { title: string; url: string }[];
}

/** Records of this very barcode that the app already trusts to answer "nothing found". One person's entry is not enough. */
const CLEARS: readonly Origin[] = ["your_packet", "catalogue", "matched_people", "open_food_facts"];
/** Not (surely) a record of this packet, so agreement has to be shown before it may fill a gap. */
const MUST_MATCH: readonly Origin[] = ["web", "other_pack"];
const MIN_SHARED = 2;

const stated = (rows: NutrientRecord[] | undefined) => rows?.find((r) => r.declaredValue !== null);
const byNutrient = (rows: NutrientRecord[]) => {
  const m = new Map<NutrientId, NutrientRecord[]>();
  for (const r of rows) m.set(r.nutrientId, [...(m.get(r.nutrientId) ?? []), r]);
  return m;
};

/** null = may fill gaps; otherwise the nutrients that speak against it. */
function objection(have: Map<NutrientId, NutrientRecord[]>, next: Map<NutrientId, NutrientRecord[]>, origin: Origin): NutrientId[] | null {
  const strict = MUST_MATCH.includes(origin);
  const differ: NutrientId[] = [];
  let shared = 0;
  for (const [id, rows] of next) {
    const a = stated(have.get(id));
    const b = stated(rows);
    if (!a || !b) continue;
    const r = compareNutrient(id, a, b);
    if (r.reasons.includes("different_basis")) continue; // cannot be put side by side: says nothing either way
    shared++;
    if (r.status === "USER_VERIFICATION_REQUIRED" || r.reasons.includes("per_g_vs_per_ml") || (strict && r.status !== "VERIFIED")) differ.push(id);
  }
  return differ.length || (strict && shared < MIN_SHARED) ? differ : null;
}

export function mergeLayers(results: LayerResult[]): Merged {
  const ordered = [...results].sort((a, b) => ORIGINS.indexOf(a.origin) - ORIGINS.indexOf(b.origin));
  const nutrients = new Map<NutrientId, NutrientRecord[]>();
  const sources: Merged["sources"] = {};
  const refused: Merged["refused"] = [];
  const kept = new Set(ordered);
  let base: LayerResult | null = null;

  for (const r of ordered) {
    const rows = byNutrient(r.nutrients);
    if (![...rows.values()].some(stated)) continue;
    if (base) {
      if (r.origin === "estimate") continue;
      const against = objection(nutrients, rows, r.origin);
      if (against) {
        refused.push({ origin: r.origin, nutrients: against });
        if (MUST_MATCH.includes(r.origin)) kept.delete(r); // probably another product: its words are left out as well
        continue;
      }
    }
    for (const [id, list] of rows) {
      if (stated(nutrients.get(id))) continue;
      if (stated(list)) sources[id] = { layer: r.layer, origin: r.origin };
      else if (nutrients.has(id)) continue; // keep the better source's own "not declared"
      nutrients.set(id, list);
    }
    base ??= r;
  }

  const sameProduct = ordered.filter((r) => r.origin !== "other_pack" && r.origin !== "estimate");
  const product: Facts = {};
  for (const { product: p } of sameProduct) {
    for (const k of ["name", "brand", "variant", "category", "fssaiLicence"] as const) product[k] ??= p[k]?.trim() || undefined;
    if (!product.netQty && p.netQty && p.netUnit) Object.assign(product, { netQty: p.netQty, netUnit: p.netUnit });
    if (!product.servingQty && p.servingQty && p.servingUnit) Object.assign(product, { servingQty: p.servingQty, servingUnit: p.servingUnit });
  }

  // Words of the same barcode always warn, even when its numbers disagree.
  const words = [...kept];
  const listed = words.filter((r) => r.ingredients?.trim());
  const tags = (k: "allergenTags" | "tracesTags") => [...new Set(words.flatMap((r) => r[k] ?? []))];
  const top = listed[0];
  return {
    product,
    nutrients: [...nutrients.values()].flat(),
    sources,
    base,
    ingredients: top ? { text: top.ingredients!.trim(), layer: top.layer, origin: top.origin } : null,
    warn: { ingredients: listed.map((r) => r.ingredients!.trim()).join(". ") || null, allergenTags: tags("allergenTags"), tracesTags: tags("tracesTags") },
    clears: listed.some((r) => CLEARS.includes(r.origin)),
    refused,
    fromPack: Object.values(sources).some((s) => s.origin === "other_pack") ? (words.find((r) => r.origin === "other_pack")?.fromPack ?? null) : null,
    links: words.flatMap((r) => r.links ?? []),
  };
}

const FAMILIAR_SUGARS = ["sugar", "cane sugar", "brown sugar", "jaggery", "gur", "khandsari", "honey"];
/** "INS 1105" or "E 471" written out, whether or not our reference file names it. */
const WRITTEN_INS = /\b(?:ins|e)[\s.-]*(?:no\.?\s*)?(\d{3,4}[a-e]?)\b/gi;

/** What the ingredient text itself names: facts only, no judgement. */
export function ingredientFacts(text: string | null): Pick<ProductNutritionPayload, "ingredients_list" | "additives_ins" | "flags"> {
  const decoded = decodeIngredients(text);
  if (!text || !decoded) return { ingredients_list: [], additives_ins: [], flags: [] };
  const main = labelParts(text)?.main ?? "";
  const flags: ProductNutritionPayload["flags"] = [];
  if (hits(main, PALM_TERMS).length) flags.push("palm_oil");
  if (decoded.sugarNames.some((n) => !FAMILIAR_SUGARS.includes(n))) flags.push("hidden_sugars");
  if (hits(main, FLAVOUR_TERMS).length || decoded.lines.some((l) => MARKER_CLASSES.some((c) => l.fn?.includes(c)))) flags.push("ultra_processed_markers");
  const ins = [...decoded.lines.flatMap((l) => (l.ins ? [l.ins] : [])), ...[...text.matchAll(WRITTEN_INS)].map((m) => m[1].toLowerCase())];
  return { ingredients_list: splitIngredients(text), additives_ins: [...new Set(ins)], flags };
}

/** The API view of a merged product; null when no source had anything to show. */
export function toPayload(m: Merged, barcode: string | null): ProductNutritionPayload | null {
  const lead: From | null = m.base ?? m.ingredients;
  if (!lead) return null;
  const { basis, values } = per100Values(m.nutrients);
  const field_sources: ProductNutritionPayload["field_sources"] = {};
  for (const [id, from] of Object.entries(m.sources) as [NutrientId, From][]) {
    const f = FIELD_OF[id];
    if (f && values[f] !== undefined) field_sources[f] = { layer: from.layer, origin: from.origin };
  }
  if (m.ingredients) field_sources.ingredients_raw = { layer: m.ingredients.layer, origin: m.ingredients.origin };
  // The badge is the weakest one among the values shown: one estimated number is not covered by a matched record.
  const ranges = per100Ranges(m.nutrients);
  const badges = [lead, ...Object.values(m.sources)].map((s) => BADGE[s.origin]);
  const badge = (["estimated", "live_decoded", "verified"] as const).find((b) => badges.includes(b))!;
  const alerts = allergenAlerts(m.warn);
  const { servingQty, servingUnit, fssaiLicence } = m.product;
  return {
    barcode,
    gs1_prefix: gs1Prefix(barcode),
    brand: m.product.brand?.slice(0, 120) ?? null,
    product_name: m.product.name?.slice(0, 200) ?? null,
    category: m.product.category?.slice(0, 120) ?? null,
    ...(fssaiLicence ? { fssai_number: fssaiLicence.slice(0, 40) } : {}),
    basis,
    energy_kcal: values.energy_kcal ?? null,
    protein_g: values.protein_g ?? null,
    carbs_g: values.carbs_g ?? null,
    total_sugar_g: values.total_sugar_g ?? null,
    added_sugar_g: values.added_sugar_g ?? null,
    fat_g: values.fat_g ?? null,
    saturated_fat_g: values.saturated_fat_g ?? null,
    sodium_mg: values.sodium_mg ?? null,
    ...(Object.keys(ranges).length ? { ranges } : {}),
    ...(values.fiber_g !== undefined ? { fiber_g: values.fiber_g } : {}),
    ...(values.trans_fat_g !== undefined ? { trans_fat_g: values.trans_fat_g } : {}),
    ...(values.cholesterol_mg !== undefined ? { cholesterol_mg: values.cholesterol_mg } : {}),
    ...(servingQty && servingUnit ? { ...(servingUnit === "g" && Number(servingQty) > 0 ? { serving_size_g: Number(servingQty) } : {}), serving_label: `${servingQty} ${servingUnit}`.slice(0, 40) } : {}),
    ingredients_raw: m.ingredients?.text ?? null,
    ...ingredientFacts(m.ingredients?.text ?? null),
    allergens: alerts.filter((a) => a.state === "present").map((a) => a.id),
    allergens_may_contain: alerts.filter((a) => a.state === "may_contain").map((a) => a.id),
    allergens_checked: m.clears && alerts.every((a) => a.state !== "insufficient"),
    confidence_badge: badge,
    source_layer: lead.layer,
    field_sources,
    scan_count: badge === "verified" ? (m.base?.people ?? 1) : 1,
    is_locked: badge === "verified",
  };
}
