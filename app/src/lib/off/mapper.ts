// Strict Open Food Facts → RAHASYA mapping, pinned to OBSERVED responses (src/lib/__fixtures__/off-*.json,
// captured from staging 2026-12-05; see docs/open-food-facts.md). Any other shape is rejected, never guessed.
//  * Product READ v3.6, schema_version 1004: nutrition.input_sets[] (source, preparation, per, per_quantity, per_unit,
//    nutrients{ key: {value, value_string, unit} }).
//  * Search v2: legacy flat `nutriments` (<key>_100g, <key>_unit) + nutrition_data_per.
// Values are community data: source open_food_facts, state external_record, evidence external_community. Missing
// stays missing (null + reason), sodium and salt are kept exactly as given and never derived from each other.
import { marketOf } from "@/nutrition/identity";
import { z } from "zod";
import type { ProductInfo } from "@/contracts";
import type { CatalogueProduct } from "@/types/catalogue";
import type { Basis, DeclaredUnit, NutrientId, NutrientRecord, QtyUnit } from "@/types/nutrition";
import { ESSENTIALS } from "@/nutrition/essentials";

export const SUPPORTED_SCHEMA_VERSIONS = [1004] as const;
export const OFF_API_VERSION = "v3.6";

/** OFF nutrient keys → RAHASYA nutrient ids. energy-kcal preferred; kJ "energy" used only when kcal is absent. */
const KEY_MAP: [string, NutrientId][] = [
  ["energy-kcal", "energy"],
  ["proteins", "protein"],
  ["carbohydrates", "carbohydrate"],
  ["sugars", "total_sugars"],
  ["added-sugars", "added_sugars"],
  ["fat", "total_fat"],
  ["saturated-fat", "saturated_fat"],
  ["trans-fat", "trans_fat"],
  ["sodium", "sodium"],
  ["salt", "salt"],
  ["fiber", "fibre"],
  ["cholesterol", "cholesterol"],
];
const PRINTED: Record<string, string> = {
  "energy-kcal": "Energy",
  energy: "Energy",
  proteins: "Protein",
  carbohydrates: "Carbohydrate",
  sugars: "Total sugars",
  "added-sugars": "Added sugars",
  fat: "Total fat",
  "saturated-fat": "Saturated fat",
  "trans-fat": "Trans fat",
  sodium: "Sodium",
  salt: "Salt",
  fiber: "Dietary fibre",
  cholesterol: "Cholesterol",
};
export { ESSENTIALS };

const UNIT: Record<string, DeclaredUnit> = { g: "g", mg: "mg", "µg": "mcg", mcg: "mcg", kcal: "kcal", kJ: "kJ", kj: "kJ" };
const decimalStr = /^\d+(\.\d+)?$/;

const NutrientValueZ = z.object({ value: z.number().optional(), value_string: z.string().optional(), unit: z.string() });
const InputSetZ = z.object({
  source: z.string(),
  preparation: z.string(),
  per: z.string(),
  per_quantity: z.number().optional(),
  per_unit: z.string().optional(),
  last_updated_t: z.number().optional(),
  nutrients: z.record(z.string(), NutrientValueZ),
});
export const OffProductV36Z = z.object({
  status: z.literal("success"),
  product: z.object({
    code: z.string().regex(/^\d{8,14}$/),
    schema_version: z.number(),
    product_name: z.string().optional(),
    brands: z.string().optional(),
    quantity: z.string().optional(),
    product_quantity: z.union([z.number(), z.string()]).optional(),
    product_quantity_unit: z.string().optional(),
    serving_size: z.string().optional(),
    categories_tags: z.array(z.string()).optional(),
    countries_tags: z.array(z.string()).optional(),
    last_modified_t: z.number().optional(),
    ingredients_text: z.string().optional(),
    allergens_tags: z.array(z.string()).optional(),
    traces_tags: z.array(z.string()).optional(),
    // Observed: a record with no nutrition data comes back as `nutrition: {}` (no input_sets).
    nutrition: z.object({ input_sets: z.array(InputSetZ).optional() }).optional(),
  }),
});

export type OffMapped = {
  product: ProductInfo;
  nutrients: NutrientRecord[];
  /** Essentials that the record does not provide (shown as "missing", never 0). */
  missingEssentials: NutrientId[];
  countriesTags: string[];
  ingredients: string | null;
  allergenTags: string[];
  tracesTags: string[];
};
export type OffMapResult =
  | { kind: "ok"; data: OffMapped }
  | { kind: "incomplete"; reason: "no_packaging_nutrition" | "missing_essentials"; data: OffMapped | null }
  | { kind: "unrecognised_schema"; detail: string };

const qtyUnit = (u: string | undefined): QtyUnit | null => (u === "g" || u === "ml" ? u : null);
const num = (v: number | string | undefined): string | null => {
  if (v === undefined) return null;
  const s = String(v).trim();
  return decimalStr.test(s) && Number(s) > 0 ? s : null;
};
/** Serving size only when it carries an explicit g/ml unit ("30 g"); "10" alone is ambiguous → null. */
export function parseServing(s: string | undefined): { qty: string; unit: QtyUnit } | null {
  const m = s?.trim().match(/^(\d+(?:\.\d+)?)\s?(g|ml)$/i);
  return m && Number(m[1]) > 0 ? { qty: m[1], unit: m[2].toLowerCase() as QtyUnit } : null;
}
const iso = (t: number | undefined) => (t && Number.isFinite(t) ? new Date(t * 1000).toISOString() : null);
const categoryOf = (tags: string[] | undefined) => (tags && tags.length ? tags[tags.length - 1] : null);

function record(id: NutrientId, key: string, base: Omit<NutrientRecord, "nutrientId" | "printedName" | "declaredValue" | "declaredUnit" | "unavailableReason">, value: string | null, unit: DeclaredUnit | null): NutrientRecord {
  return {
    ...base,
    nutrientId: id,
    printedName: PRINTED[key] ?? key,
    declaredValue: value,
    declaredUnit: value === null ? null : unit,
    unavailableReason: value === null ? "not_extracted" : null,
  };
}

/** Builds the nutrient list from a per-basis value lookup; absent / unit-less / unknown-unit values stay missing. */
function buildNutrients(
  get: (key: string) => { value: string | null; unit: string | undefined } | null,
  basis: Basis,
  common: Omit<NutrientRecord, "nutrientId" | "printedName" | "declaredValue" | "declaredUnit" | "unavailableReason" | "basis">,
): NutrientRecord[] {
  const out: NutrientRecord[] = [];
  for (const [key, id] of KEY_MAP) {
    let k = key;
    let v = get(key);
    if (id === "energy" && (!v || v.value === null)) {
      k = "energy"; // kJ only when kcal is absent
      v = get("energy");
    }
    const unit = v?.unit !== undefined ? UNIT[v.unit] : undefined;
    const ok = v && v.value !== null && unit !== undefined;
    // Energy must be an energy unit; everything else a mass unit — otherwise the value is not usable.
    const unitFits = ok && (id === "energy" ? unit === "kcal" || unit === "kJ" : unit === "g" || unit === "mg" || unit === "mcg");
    out.push(record(id, k, { ...common, basis }, unitFits ? (v!.value as string) : null, unitFits ? unit! : null));
  }
  return out;
}

/** Map a v3.6 product READ body. Rejects any shape other than the observed one. */
export function mapProductV36(body: unknown, retrievedAt: string): OffMapResult {
  const parsed = OffProductV36Z.safeParse(body);
  if (!parsed.success) return { kind: "unrecognised_schema", detail: "envelope" };
  const p = parsed.data.product;
  if (!(SUPPORTED_SCHEMA_VERSIONS as readonly number[]).includes(p.schema_version)) return { kind: "unrecognised_schema", detail: `schema_version ${p.schema_version}` };

  const netUnit = qtyUnit(p.product_quantity_unit);
  const netQty = netUnit ? num(p.product_quantity) : null;
  const serving = parseServing(p.serving_size);
  const product: ProductInfo = {
    name: p.product_name?.trim() || null,
    brand: p.brands?.split(",")[0]?.trim() || null,
    variant: p.quantity?.trim() || null,
    netQty,
    netUnit: netQty ? netUnit : null,
    servingQty: serving?.qty ?? null,
    servingUnit: serving?.unit ?? null,
    piecesPerServing: null,
    fssaiLicence: null,
    dataSource: "open_food_facts",
    barcode: p.code,
    sourceRef: `https://world.openfoodfacts.org/product/${p.code}`,
    retrievedAt,
    sourceLastModified: iso(p.last_modified_t),
    category: categoryOf(p.categories_tags),
    categoryTags: p.categories_tags ?? [],
  };
  const extras = { countriesTags: p.countries_tags ?? [], ingredients: p.ingredients_text?.trim() || null, allergenTags: p.allergens_tags ?? [], tracesTags: p.traces_tags ?? [] };

  // Only values the record says came from the packaging, as sold, per 100 g / 100 ml / serving.
  const sets = (p.nutrition?.input_sets ?? []).filter((s) => s.source === "packaging" && s.preparation === "as_sold");
  const pick = sets.find((s) => s.per === "100g") ?? sets.find((s) => s.per === "100ml") ?? sets.find((s) => s.per === "serving");
  if (!pick) return { kind: "incomplete", reason: "no_packaging_nutrition", data: { product, nutrients: [], missingEssentials: ESSENTIALS, ...extras } };

  let basis: Basis;
  if (pick.per === "100g" || pick.per === "100ml") {
    const want = pick.per === "100g" ? "g" : "ml";
    if ((pick.per_unit !== undefined && pick.per_unit !== want) || (pick.per_quantity !== undefined && pick.per_quantity !== 100))
      return { kind: "unrecognised_schema", detail: `per ${pick.per} vs ${pick.per_quantity}${pick.per_unit}` };
    basis = pick.per === "100g" ? "per_100g" : "per_100ml";
  } else {
    // Per serving: the set's own quantity is the serving size, only when explicit and in g/ml.
    const u = qtyUnit(pick.per_unit);
    const q = u ? num(pick.per_quantity) : null;
    if (!u || !q) return { kind: "unrecognised_schema", detail: "per serving without explicit quantity" };
    if (product.servingQty && (product.servingQty !== q || product.servingUnit !== u)) return { kind: "unrecognised_schema", detail: "serving size conflict" };
    product.servingQty = q;
    product.servingUnit = u;
    basis = "per_serving";
  }

  const common = {
    servingQty: product.servingQty,
    servingUnit: product.servingUnit,
    netQty: product.netQty,
    netUnit: product.netUnit,
    piecesPerServing: null,
    pieceWeight: null,
    normalised: null,
    source: "open_food_facts" as const,
    extractionState: "external_record" as const,
    evidenceStatus: "external_community" as const,
    productId: `off:${p.code}`,
    variantId: `off:${p.code}`,
    capturedAt: retrievedAt,
  };
  const nutrients = buildNutrients(
    (k) => {
      const n = pick.nutrients[k];
      if (!n) return null;
      const s = n.value_string?.trim() ?? (n.value !== undefined ? String(n.value) : "");
      return { value: decimalStr.test(s) ? s : null, unit: n.unit };
    },
    basis,
    common,
  );
  const missingEssentials = ESSENTIALS.filter((id) => !nutrients.some((n) => n.nutrientId === id && n.declaredValue !== null));
  const data = { product, nutrients, missingEssentials, ...extras };
  if (missingEssentials.length === ESSENTIALS.length) return { kind: "incomplete", reason: "missing_essentials", data };
  return missingEssentials.length ? { kind: "incomplete", reason: "missing_essentials", data } : { kind: "ok", data };
}

/** v3 "not found" envelope as observed (HTTP 404, status "failure", result.id "product_not_found"). */
export const isNotFoundV36 = (body: unknown) =>
  z.object({ status: z.literal("failure"), result: z.object({ id: z.literal("product_not_found") }) }).safeParse(body).success;

// ---------- v2 search (candidates) ----------
const SearchProductZ = z.object({
  code: z.string(),
  product_name: z.string().optional(),
  brands: z.string().optional(),
  quantity: z.string().optional(),
  product_quantity: z.union([z.number(), z.string()]).optional(),
  product_quantity_unit: z.string().optional(),
  serving_size: z.string().optional(),
  nutrition_data_per: z.string().optional(),
  nutriments: z.record(z.string(), z.union([z.number(), z.string()])).optional(),
  categories_tags: z.array(z.string()).optional(),
  countries_tags: z.array(z.string()).optional(),
  last_modified_t: z.number().optional(),
  ingredients_text: z.string().optional(),
});
export const OffSearchZ = z.object({
  count: z.number(),
  page: z.union([z.number(), z.string()]),
  page_count: z.number(),
  page_size: z.number(),
  products: z.array(z.unknown()),
});

/**
 * Map one v2 search product to a community candidate. Only per-100 g / per-100 ml values (`<key>_100g` with an
 * explicit `<key>_unit`) are used; a liquid pack declared "per 100g" is ambiguous and rejected. Null = unusable.
 */
export function mapSearchProduct(raw: unknown, retrievedAt: string): (CatalogueProduct & { countriesTags: string[]; categoriesTags: string[] }) | null {
  const r = SearchProductZ.safeParse(raw);
  if (!r.success || !/^\d{8,14}$/.test(r.data.code)) return null;
  const p = r.data;
  const netUnit = qtyUnit(p.product_quantity_unit);
  const netQty = netUnit ? num(p.product_quantity) : null;
  const per = p.nutrition_data_per;
  if (per !== "100g" && per !== "100ml") return null;
  const basis: Basis = per === "100g" ? "per_100g" : "per_100ml";
  if (netUnit && (basis === "per_100g") !== (netUnit === "g")) return null; // mass/volume disagreement → ambiguous
  const serving = parseServing(p.serving_size);
  const n = p.nutriments ?? {};
  const name = p.product_name?.trim();
  const brand = p.brands?.split(",")[0]?.trim();
  if (!name || !brand || !netQty || !netUnit) return null;
  const nutrients = buildNutrients(
    (k) => {
      const v = n[`${k}_100g`];
      if (v === undefined) return null;
      const s = String(v).trim();
      return { value: decimalStr.test(s) ? s : null, unit: typeof n[`${k}_unit`] === "string" ? (n[`${k}_unit`] as string) : undefined };
    },
    basis,
    {
      servingQty: serving?.qty ?? null,
      servingUnit: serving?.unit ?? null,
      netQty,
      netUnit,
      piecesPerServing: null,
      pieceWeight: null,
      normalised: null,
      source: "open_food_facts",
      extractionState: "external_record",
      evidenceStatus: "external_community",
      productId: `off:${p.code}`,
      variantId: `off:${p.code}`,
      capturedAt: retrievedAt,
    },
  );
  return {
    id: `off:${p.code}`,
    name,
    brand,
    variant: p.quantity?.trim() || `${netQty} ${netUnit}`,
    netQty,
    netUnit,
    barcode: p.code,
    category: categoryOf(p.categories_tags) ?? "",
    servingQty: serving?.qty ?? null,
    servingUnit: serving?.unit ?? null,
    ingredients: p.ingredients_text?.trim() || null,
    allergensDeclared: null,
    fssaiLicence: null,
    evidenceStatus: "external_community",
    lastVerifiedAt: retrievedAt,
    recallStatus: "not_checked_by_app",
    nutrients,
    isSample: false,
    countriesTags: p.countries_tags ?? [],
    categoriesTags: p.categories_tags ?? [],
    categoryTags: p.categories_tags ?? [],
    provenance: {
      sourceType: "OPEN_FOOD_FACTS",
      recordId: p.code,
      url: `https://world.openfoodfacts.org/product/${p.code}`,
      retrievedAt,
      market: marketOf(p.countries_tags),
    },
  };
}
