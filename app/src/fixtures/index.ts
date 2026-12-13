// Fixtures (T-03, T-45). SAMPLE DATA — NOT A REAL PRODUCT. Always rendered with the "Sample — not live" badge.
// Values are illustrative placeholders (they reuse the doc 07 golden-case numbers), not a transcription of any pack.
import type { NutrientId, NutrientRecord } from "@/types/nutrition";
import type { CatalogueProduct, ExtractResult } from "@/types/catalogue";
import type { PackText } from "@/contracts";
import offProduct from "@/lib/__fixtures__/off-v3.6-product-found.json";
import offBoost from "@/lib/__fixtures__/off-v3.6-product-boost.json";
import offDairyMilk from "@/lib/__fixtures__/off-v3.6-product-dairymilk.json";
import { mapProductV36 } from "@/lib/off/mapper";
import type { BarcodeView } from "@/lib/productView";

export type FixtureName = "clear" | "partial" | "unreadable";
export const FIXTURE_NAMES: readonly FixtureName[] = ["clear", "partial", "unreadable"];

const CAPTURED = "2026-12-05T00:00:00Z";

type Row = [NutrientId, string, string | null, NutrientRecord["declaredUnit"], NutrientRecord["unavailableReason"]?];

function rows(
  productId: string,
  base: Partial<NutrientRecord>,
  list: Row[],
  common: Pick<NutrientRecord, "source" | "extractionState" | "evidenceStatus">,
): NutrientRecord[] {
  return list.map(([nutrientId, printedName, value, unit, reason]) => ({
    nutrientId,
    printedName,
    declaredValue: value,
    declaredUnit: value === null ? null : unit,
    basis: "per_100g",
    servingQty: "30",
    servingUnit: "g",
    netQty: "150",
    netUnit: "g",
    piecesPerServing: null,
    pieceWeight: null,
    normalised: null,
    ...common,
    ...(value === null
      ? { extractionState: reason === "not_readable" ? "not_readable" : "not_declared", unavailableReason: reason ?? "not_declared" }
      : { unavailableReason: null }),
    productId,
    variantId: `${productId}-v1`,
    capturedAt: CAPTURED,
    ...base,
  }));
}

const photo = { source: "package_photo", extractionState: "awaiting_confirmation", evidenceStatus: "extracted_from_package_photo" } as const;

const SAMPLE_PRODUCT = {
  name: "Sample biscuit (fixture)",
  brand: "Sample brand",
  variant: "Original 150 g",
  netQty: "150",
  netUnit: "g",
  servingQty: "30",
  servingUnit: "g",
  piecesPerServing: null,
  fssaiLicence: null,
} as const;

const EMPTY_PACK: PackText = { ingredients: null, allergenStatement: null, mayContainStatement: null, vegMark: null, claims: [], bestBefore: null, mfgDate: null, unreadable: [] };

export const FIXTURES: Record<FixtureName, ExtractResult> = {
  clear: {
    status: "ok",
    scanId: "fixture-clear",
    isSample: true,
    product: SAMPLE_PRODUCT,
    nutrients: rows("fixture-clear", {}, [
      ["energy", "Energy", "480", "kcal"],
      ["protein", "Protein", "6.5", "g"],
      ["carbohydrate", "Carbohydrate", "68", "g"],
      ["total_sugars", "Total Sugars", "24.5", "g"],
      ["added_sugars", "Added Sugars", "20", "g"],
      ["total_fat", "Total Fat", "20", "g"],
      ["saturated_fat", "Saturated Fat", "9.5", "g"],
      ["trans_fat", "Trans Fat", "0.1", "g"],
      ["sodium", "Sodium", "293", "mg"],
    ], photo),
    // T1/T3: claims printed on the sample pack. "Low fat" does not match its own table (20 g fat per 100 g).
    pack: { ...EMPTY_PACK, claims: ["Low fat", "Source of protein"] },
  },
  partial: {
    status: "ok",
    scanId: "fixture-partial",
    isSample: true,
    product: { ...SAMPLE_PRODUCT, name: "Sample biscuit (partly readable fixture)" },
    nutrients: rows("fixture-partial", {}, [
      ["energy", "Energy", "480", "kcal"],
      ["protein", "Protein", null, null, "not_readable"],
      ["carbohydrate", "Carbohydrate", "68", "g"],
      ["total_sugars", "Total Sugars", "24.5", "g"],
      ["added_sugars", "Added Sugars", null, null, "not_declared"],
      ["total_fat", "Total Fat", null, null, "not_readable"],
      ["saturated_fat", "Saturated Fat", "9.5", "g"],
      ["sodium", "Sodium", "293", "mg"],
    ], photo),
    pack: { ...EMPTY_PACK, vegMark: "green", unreadable: ["ingredients"] },
  },
  unreadable: { status: "retake", issues: ["blur"], isSample: true },
};

// Sample rows are NOT double-transcribed, so they never claim that source; the UI shows the sample badge instead.
const catalogue = {
  source: "user_entry",
  extractionState: "user_confirmed",
  evidenceStatus: "not_checked",
} as const;

/** Sample catalogue for fixture mode only. Evidence is "Not checked" — these were never transcribed. */
export const SAMPLE_CATALOGUE: CatalogueProduct[] = [
  {
    id: "00000000-0000-4000-8000-000000000001",
    name: "Sample biscuit (fixture)",
    brand: "Sample brand",
    variant: "Original 150 g",
    netQty: "150",
    netUnit: "g",
    barcode: null,
    category: "biscuits",
    servingQty: "30",
    servingUnit: "g",
    ingredients: "Sample ingredients (fixture)",
    allergensDeclared: "Contains wheat (sample)",
    fssaiLicence: null,
    evidenceStatus: "not_checked",
    lastVerifiedAt: "2026-12-05",
    recallStatus: "not_checked_by_app",
    isSample: true,
    nutrients: rows("00000000-0000-4000-8000-000000000001", {}, [
      ["energy", "Energy", "480", "kcal"],
      ["total_sugars", "Total Sugars", "24.5", "g"],
      ["saturated_fat", "Saturated Fat", "9.5", "g"],
      ["sodium", "Sodium", "293", "mg"],
    ], catalogue),
  },
  {
    id: "00000000-0000-4000-8000-000000000002",
    name: "Sample oat biscuit (fixture)",
    brand: "Sample brand",
    variant: "Oats 120 g",
    netQty: "120",
    netUnit: "g",
    barcode: null,
    category: "biscuits",
    servingQty: "25",
    servingUnit: "g",
    ingredients: "Sample ingredients (fixture)",
    allergensDeclared: "Contains wheat, oats (sample)",
    fssaiLicence: null,
    evidenceStatus: "not_checked",
    lastVerifiedAt: "2026-12-05",
    recallStatus: "not_checked_by_app",
    isSample: true,
    nutrients: rows(
      "00000000-0000-4000-8000-000000000002",
      { servingQty: "25", netQty: "120" },
      [
        ["energy", "Energy", "455", "kcal"],
        ["total_sugars", "Total Sugars", "14", "g"],
        ["saturated_fat", "Saturated Fat", "7.2", "g"],
        ["sodium", "Sodium", "410", "mg"],
      ],
      catalogue,
    ),
  },
];

export function isFixtureName(s: string | null | undefined): s is FixtureName {
  return !!s && (FIXTURE_NAMES as readonly string[]).includes(s);
}

/**
 * Sample barcode mode: a REAL Open Food Facts staging record captured on 2026-12-05 (community data), replayed
 * offline. Always shown with "Sample — not live": it is a recorded response, not a live lookup.
 */
export const SAMPLE_BARCODE = offProduct.body.product.code;
const SAMPLE_PRODUCTS = [offProduct, offBoost, offDairyMilk] as { body: unknown; capturedAt: string }[];
export const SAMPLE_BARCODES = ["8909106018327", "7622202818332", SAMPLE_BARCODE];
export function sampleBarcodeView(code: string): BarcodeView {
  const rec = SAMPLE_PRODUCTS.find((f) => (f.body as { product?: { code?: string } }).product?.code === code);
  if (!rec) return { k: "not_found" };
  const m = mapProductV36(rec.body, rec.capturedAt);
  if (m.kind === "unrecognised_schema" || !m.data) return { k: "not_found" };
  const d = m.data;
  return {
    k: "product",
    incomplete: m.kind === "incomplete",
    current: { scanId: `sample-off-${code}`, product: d.product, nutrients: d.nutrients, missingEssentials: d.missingEssentials, countriesTags: d.countriesTags, ingredients: d.ingredients, allergenTags: d.allergenTags, tracesTags: d.tracesTags },
  };
}
