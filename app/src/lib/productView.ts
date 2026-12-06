// Pure view logic for discovery + Quick View (unit-tested). No React, no network.
import type { ProductInfo } from "@/contracts";
import type { CatalogueProduct } from "@/types/catalogue";
import type { NutrientId, NutrientRecord, Portion } from "@/types/nutrition";
import { familyLens, type LensRow } from "@/nutrition/familyLens";
import { ESSENTIALS } from "@/nutrition/essentials";
import type { RecentKind } from "./recents";
import { matchProduct, type MatchInfo } from "./match";

export interface Current {
  scanId: string;
  product: ProductInfo;
  nutrients: NutrientRecord[];
  missingEssentials?: NutrientId[];
  countriesTags?: string[];
  /** Ingredient text as the source gives it (used by the sanity check; never rewritten). */
  ingredients?: string | null;
  /** The source's own allergen and trace tags (e.g. "en:milk"); empty when the source lists none. */
  allergenTags?: string[];
  tracesTags?: string[];
  match?: MatchInfo;
  verification?: import("@/components/AppState").Verification;
}

// ---------- barcode lookup results (client side of /api/products/barcode/:code) ----------
export type BarcodeView =
  | { k: "product"; current: Current; incomplete: boolean }
  | { k: "variants"; products: CatalogueProduct[] }
  /** Every source answered and none has this exact product → the recovery flow (never a dead end). */
  | { k: "not_found"; storeInternal?: boolean }
  | { k: "error"; message: string; retry: boolean };

/** Message keys per failure; 429 (rate limited) and 503 (OFF down) never share wording. */
export const LOOKUP_ERROR: Record<string, { message: string; retry: boolean }> = {
  rate_limited: { message: "lookup.rateLimited", retry: true },
  service_unavailable: { message: "lookup.serviceUnavailable", retry: true },
  not_configured: { message: "lookup.notConfigured", retry: false },
  unrecognised: { message: "lookup.unrecognised", retry: false },
  incomplete: { message: "lookup.incomplete", retry: false },
  bad_barcode: { message: "barcode.invalid", retry: false },
  limiter_unavailable: { message: "lookup.unavailable", retry: true },
  offline: { message: "app.offline", retry: true },
};

const strings = (x: unknown) => (Array.isArray(x) ? x.filter((v): v is string => typeof v === "string").slice(0, 50) : []);
export function barcodeView(status: number, body: unknown): BarcodeView {
  const b = (body ?? {}) as Record<string, unknown>;
  if (status === 200 && b.status === "catalogue" && Array.isArray(b.products)) {
    const products = b.products as CatalogueProduct[];
    return products.length === 1 ? { k: "product", current: catalogueToCurrent(products[0]), incomplete: false } : { k: "variants", products };
  }
  if (status === 200 && (b.status === "ok" || b.status === "incomplete") && b.product && Array.isArray(b.nutrients)) {
    const product = b.product as ProductInfo;
    return {
      k: "product",
      incomplete: b.status === "incomplete",
      current: {
        scanId: `off:${product.barcode}`,
        product,
        nutrients: b.nutrients as NutrientRecord[],
        missingEssentials: (b.missingEssentials as NutrientId[]) ?? [],
        countriesTags: (b.countriesTags as string[]) ?? [],
        ingredients: typeof b.ingredients === "string" ? b.ingredients : null,
        allergenTags: strings(b.allergenTags),
        tracesTags: strings(b.tracesTags),
        // Found by its own barcode: the record is the one the barcode names (no separate OCR identity here).
        match: { ...matchProduct({ barcode: product.barcode }, { id: `off:${product.barcode}`, barcode: product.barcode, name: product.name }, true), ocr: null },
      },
    };
  }
  if (status === 404) return { k: "not_found", storeInternal: (b.discovery as { storeInternal?: boolean } | undefined)?.storeInternal === true };
  const code = ((b.error as { code?: string } | undefined)?.code ?? "") as string;
  return { k: "error", ...(LOOKUP_ERROR[code] ?? { message: "lookup.unavailable", retry: true }) };
}

export function catalogueToCurrent(p: CatalogueProduct): Current {
  return {
    scanId: p.isSample ? p.id : `cat:${p.id}`,
    product: {
      name: p.name,
      brand: p.brand,
      variant: p.variant,
      netQty: p.netQty,
      netUnit: p.netUnit,
      servingQty: p.servingQty,
      servingUnit: p.servingUnit,
      piecesPerServing: p.nutrients[0]?.piecesPerServing ?? null,
      fssaiLicence: p.fssaiLicence,
      dataSource: "catalogue",
      barcode: p.barcode,
      retrievedAt: p.lastVerifiedAt,
      category: p.category,
    },
    nutrients: p.nutrients,
    ingredients: p.ingredients,
    missingEssentials: ESSENTIALS.filter((id) => !p.nutrients.some((n) => n.nutrientId === id && n.declaredValue !== null)),
  };
}

// ---------- search: one product, several exact variants / packs ----------
export interface ProductGroup {
  key: string;
  brand: string;
  name: string;
  variants: CatalogueProduct[];
}
export function groupVariants(products: CatalogueProduct[]): ProductGroup[] {
  const m = new Map<string, ProductGroup>();
  for (const p of products) {
    const key = `${p.brand.trim().toLowerCase()}|${p.name.trim().toLowerCase()}`;
    const g = m.get(key) ?? { key, brand: p.brand, name: p.name, variants: [] };
    g.variants.push(p);
    m.set(key, g);
  }
  for (const g of m.values()) g.variants.sort((a, b) => a.variant.localeCompare(b.variant) || Number(a.netQty) - Number(b.netQty));
  return [...m.values()];
}
/** Sample-mode search over the sample catalogue (same matching as the server: brand / name / variant). */
export function searchLocal(products: CatalogueProduct[], q: string): CatalogueProduct[] {
  const s = q.trim().toLowerCase();
  if (s.length < 2) return [];
  return products.filter((p) => [p.brand, p.name, p.variant].some((x) => x.toLowerCase().includes(s)));
}

// ---------- Quick View ----------
/** Lens rows for one hypothetical portion (no profile data): every value carries its provenance and formula. */
export function quickRows(records: NutrientRecord[], portion: Portion): LensRow[] {
  return familyLens(records, [{ profileId: "quick", displayName: "", isIllustrative: false, portion, targets: [] }])[0]?.rows ?? [];
}
export const essentialRows = (rows: LensRow[]) => ESSENTIALS.map((id) => rows.find((r) => r.nutrientId === id)).filter((r): r is LensRow => !!r);

export type QuickSource = "photo" | "manual" | "open_food_facts" | "catalogue" | "sample";
export function quickSource(c: Current, sample: boolean): QuickSource {
  if (sample) return "sample";
  switch (c.product.dataSource) {
    case "open_food_facts":
      return "open_food_facts";
    case "catalogue":
      return "catalogue";
    case "manual":
      return "manual";
    default:
      return c.nutrients.some((n) => n.source === "user_entry") ? "manual" : "photo";
  }
}

/** Family Lens and Compare need a persisted scan (live) or sample data; external records stay view-only in Phase 2. */
export function quickActions(c: Current, sample: boolean): { family: boolean; compare: boolean; concern: boolean } {
  const persisted = /^[0-9a-f-]{36}$/i.test(c.scanId);
  const fromPackage = c.nutrients.some((n) => n.source === "package_photo" || n.source === "user_correction" || n.source === "user_entry");
  const hasValues = c.nutrients.some((n) => n.declaredValue !== null);
  // Barcode (OFF) products: community comparison + on-device Family Lens. Catalogue records: on-device Family Lens.
  const off = c.product.dataSource === "open_food_facts" && !!c.product.barcode && hasValues;
  const catalogue = c.product.dataSource === "catalogue" && hasValues;
  return { family: sample || persisted || off || catalogue, compare: sample || persisted || off, concern: fromPackage || sample };
}

/** Rows still needing the user's attention on a photo/manual scan (never silently accepted). */
export function pendingRows(records: NutrientRecord[]) {
  return {
    awaiting: records.filter((r) => r.extractionState === "awaiting_confirmation"),
    needsReview: records.filter((r) => r.extractionState === "needs_review"),
    confirmed: records.filter((r) => r.extractionState === "user_confirmed" || r.extractionState === "corrected_by_user"),
  };
}
/** Field-level confirmation: Quick View opens once at least one value is confirmed; unconfirmed fields stay blocked. */
export const canOpenResult = (records: NutrientRecord[]) => pendingRows(records).confirmed.length > 0;

// ---------- barcode input ----------
/** GTIN (EAN-8/UPC-A/EAN-13/GTIN-14) check digit. A wrong digit is caught before any lookup is spent. */
export function gtinValid(code: string): boolean {
  if (!/^(\d{8}|\d{12,14})$/.test(code)) return false;
  const digits = code.split("").map(Number);
  const check = digits.pop()!;
  const sum = digits.reverse().reduce((s, d, i) => s + d * (i % 2 === 0 ? 3 : 1), 0);
  return (10 - (sum % 10)) % 10 === check;
}
export const cleanBarcode = (s: string) => s.replace(/[\s-]/g, "");

// ---------- reopen without a new photo ----------
type SampleName = "clear" | "partial" | "unreadable" | "barcode" | "catalogue";
/** Where the current product can be reopened from, without a new photo. */
export function recentRef(c: Current, sample: SampleName | null): { kind: RecentKind; ref: string } | null {
  if (sample === "barcode" && c.product.barcode) return { kind: "barcode", ref: c.product.barcode };
  if (sample && sample !== "catalogue") return { kind: "sample", ref: sample };
  if (c.scanId.startsWith("off:")) return { kind: "barcode", ref: c.scanId.slice(4) };
  if (c.scanId.startsWith("cat:")) return { kind: "catalogue", ref: c.scanId.slice(4) };
  if (sample === "catalogue") return { kind: "catalogue", ref: c.scanId };
  if (/^[0-9a-f-]{36}$/i.test(c.scanId)) return { kind: "scan", ref: c.scanId };
  return null;
}


/** "Brand Name" without repeating the brand when the record's name already is (or starts with) the brand. */
export function displayName(brand: string | null | undefined, name: string | null | undefined): string {
  const b = brand?.trim() ?? "";
  const n = name?.trim() ?? "";
  if (!b) return n;
  if (!n) return b;
  return n.toLowerCase().startsWith(b.toLowerCase()) ? n : `${b} ${n}`;
}
