// Current product / alternative record → the two sides of a comparison (the same shape that is saved). Pure.
import type { CurrentProduct } from "@/components/AppState";
import type { CompareSide } from "@/nutrition/compareTwo";
import type { CatalogueProduct } from "@/types/catalogue";
import type { NutrientRecord } from "@/types/nutrition";
import type { Side, Snapshot } from "./snapshot";

const cut = (s: string | null | undefined, n: number) => s?.trim().slice(0, n) || null;
const gtin = (s: string | null | undefined) => (s && /^\d{8,14}$/.test(s) ? s : null);

/** One value per nutrient (a per-100 column wins over per-serving), without row ids or model internals. */
function slim(records: NutrientRecord[]): NutrientRecord[] {
  const rank = (r: NutrientRecord) => (r.declaredValue === null ? 2 : r.basis === "per_100g" || r.basis === "per_100ml" ? 0 : 1);
  const best = new Map<string, NutrientRecord>();
  for (const r of records) {
    const old = best.get(r.nutrientId);
    if (!old || rank(r) < rank(old)) best.set(r.nutrientId, r);
  }
  return [...best.values()].map((r) => {
    const copy = { ...r };
    delete copy.id;
    delete copy.modelConfidence;
    return copy;
  });
}

const checked = (ns: NutrientRecord[]) => {
  const values = ns.filter((n) => n.declaredValue !== null);
  return values.length > 0 && values.every((n) => n.extractionState === "user_confirmed" || n.extractionState === "corrected_by_user");
};

export function sideFromScan(scan: CurrentProduct, name?: { name: string | null; brand: string | null }): Side {
  const p = scan.product;
  const source = p.dataSource === "open_food_facts" ? "open_food_facts" : p.dataSource === "catalogue" ? "rahasya_catalogue" : p.dataSource === "community" ? "rahasya_community" : p.dataSource === "manual" || p.dataSource === "web" || p.dataSource === "other_pack" || p.dataSource === "estimate" ? p.dataSource : "packet";
  const nutrients = slim(scan.nutrients);
  return {
    ref: (gtin(p.barcode) ?? scan.scanId).slice(0, 120),
    name: cut(name?.name ?? p.name, 200),
    brand: cut(name?.brand ?? p.brand, 120),
    variant: p.dataSource === "open_food_facts" ? null : cut(p.variant, 120),
    barcode: gtin(p.barcode),
    source,
    confirmed: checked(nutrients),
    retrievedAt: cut(p.retrievedAt, 40),
    lastModified: cut(p.sourceLastModified, 40),
    categories: (p.categoryTags?.length ? p.categoryTags : p.category ? [p.category] : []).slice(-20).map((x) => x.slice(0, 120)),
    allergens: scan.allergenTags?.length ? scan.allergenTags.slice(0, 40).map((x) => x.slice(0, 60)) : null,
    ingredients: cut(scan.ingredients, 2000),
    nutrients,
  };
}

export function sideFromProduct(p: CatalogueProduct): Snapshot["alternative"] {
  const source = p.evidenceStatus === "external_community" ? "open_food_facts" : "rahasya_catalogue";
  const barcode = gtin(p.barcode);
  return {
    ref: (source === "open_food_facts" ? (barcode ?? p.id) : p.id).slice(0, 80),
    name: cut(p.name, 200),
    brand: cut(p.brand, 120),
    variant: cut(p.variant, 120),
    barcode,
    source,
    confirmed: false,
    retrievedAt: cut(p.provenance?.retrievedAt ?? (source === "open_food_facts" ? p.lastVerifiedAt : null), 40),
    lastModified: source === "open_food_facts" ? null : cut(p.lastVerifiedAt, 40),
    categories: (p.categoryTags?.length ? p.categoryTags : p.category ? [p.category] : []).slice(-20).map((x) => x.slice(0, 120)),
    allergens: null, // a catalogue declaration is verbatim text, not tags: no difference is claimed from it
    ingredients: cut(p.ingredients, 2000),
    nutrients: slim(p.nutrients),
  };
}

export const sideLabel = (s: Side) => [s.brand && !s.name?.toLowerCase().startsWith(s.brand.toLowerCase()) ? s.brand : null, s.name].filter(Boolean).join(" ") || s.barcode || s.ref;

export const compareSide = (s: Side): CompareSide => ({
  label: sideLabel(s),
  nutrients: s.nutrients,
  categories: s.categories,
  ingredients: s.ingredients,
  allergens: s.allergens,
  identity: { barcode: s.barcode, name: s.name, brand: s.brand, variant: s.variant },
});

/** The original of a saved comparison, as a product the source comparison can check. */
export const scanFromSide = (s: Side): CurrentProduct => ({
  scanId: s.source === "rahasya_catalogue" ? `cat:${s.ref}` : s.ref,
  product: {
    name: s.name,
    brand: s.brand,
    variant: s.variant,
    netQty: null,
    netUnit: null,
    servingQty: null,
    servingUnit: null,
    piecesPerServing: null,
    fssaiLicence: null,
    barcode: s.barcode,
    dataSource: s.source === "open_food_facts" ? "open_food_facts" : s.source === "rahasya_catalogue" ? "catalogue" : s.source === "rahasya_community" ? "community" : s.source === "manual" || s.source === "web" || s.source === "other_pack" || s.source === "estimate" ? s.source : "package_photo",
    retrievedAt: s.retrievedAt,
    sourceLastModified: s.lastModified,
    categoryTags: s.categories,
  },
  nutrients: s.nutrients,
  ingredients: s.ingredients,
  allergenTags: s.allergens ?? [],
});
