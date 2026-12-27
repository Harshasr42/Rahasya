// Pure view logic for discovery + Quick View (unit-tested). No React, no network.
import { alertText } from "@/nutrition/extraction";
import { ProductCandidateZ } from "@/contracts/candidate";
import type { ProductInfo } from "@/contracts";
import type { EntryView, IdentityBlock } from "@/products/response";
import type { CatalogueProduct } from "@/types/catalogue";
import type { NutrientId, NutrientRecord, Portion } from "@/types/nutrition";
import { familyLens, type LensRow } from "@/nutrition/familyLens";
import { ESSENTIALS } from "@/nutrition/essentials";
import type { RecentKind } from "./recents";
import { matchProduct, type MatchInfo } from "./match";
import { parseQuery, rankProducts } from "@/products/search";
import type { RequiredField } from "@/lib/nutrition-resolver/schema";

/** What the resolver adds to a product: whose words may warn, whether they may clear, and what is still unknown. */
export interface ResolvedInfo {
  /** Every source's words and tags: the allergy check reads these, not only the list shown. */
  warn: { ingredients: string | null; allergenTags: string[]; tracesTags: string[] };
  clears: boolean;
  estimated: boolean;
  /** "120 g": the pack some or all values come from. */
  fromPack: string | null;
  links: { title: string; url: string }[];
  missing: RequiredField[];
  /** A source did not answer: asking again may give more. */
  retry: boolean;
  /** Small, medium, large in grams (a named common food). */
  portions?: [number, number, number];
}

export interface Current {
  scanId: string;
  product: ProductInfo;
  nutrients: NutrientRecord[];
  missingEssentials?: NutrientId[];
  countriesTags?: string[];
  /** Ingredient text as the source gives it, plus a catalogue record's own allergen statement. Never rewritten. */
  ingredients?: string | null;
  /** Packet text read with the label photos (T1). */
  pack?: import("@/contracts").PackText;
  /** The source's own allergen and trace tags (e.g. "en:milk"); empty when the source lists none. */
  allergenTags?: string[];
  tracesTags?: string[];
  match?: MatchInfo;
  verification?: import("@/components/AppState").Verification;
  finding?: ResolvedInfo;
  /** Rows had the wrong "per" and were corrected by code: the user is asked to check them. */
  basisFixed?: boolean;
}

// ---------- barcode lookup results (client side of /api/products/barcode/:code) ----------
export type BarcodeView =
  | { k: "product"; current: Current; incomplete: boolean }
  | { k: "variants"; products: CatalogueProduct[] }
  /** Discovery found candidate(s). `identity.verdict` says how sure we are; only "exact" may skip the confirmation step. */
  | { k: "identified"; identity: IdentityBlock; entries: EntryView[] }
  /** Every source answered and none has this exact product → the recovery flow (never a dead end). */
  | { k: "not_found"; storeInternal?: boolean; providers?: IdentityBlock["providers"] }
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
const VERDICTS = ["exact", "likely", "ambiguous", "different_variant", "different_pack", "different_market", "insufficient"];
/** The identified response, validated: a malformed candidate is never shown, and never silently dropped. */
function parseIdentified(b: Record<string, unknown>): BarcodeView | null {
  const id = b.identity as IdentityBlock | undefined;
  const entries = b.entries;
  if (!id || !VERDICTS.includes(id.verdict) || !Array.isArray(entries) || !entries.length || !Array.isArray(id.groups) || !id.groups.length) return null;
  const ok = entries.every((e) => e && typeof e === "object" && ProductCandidateZ.safeParse((e as EntryView).candidate).success);
  const inRange = id.groups.every((g) => Number.isInteger(g.lead) && g.lead >= 0 && g.lead < entries.length && g.members.every((m) => Number.isInteger(m) && m >= 0 && m < entries.length));
  return ok && inRange ? { k: "identified", identity: id, entries: entries as EntryView[] } : null;
}

export function barcodeView(status: number, body: unknown): BarcodeView {
  const b = (body ?? {}) as Record<string, unknown>;
  if (status === 200 && b.status === "identified") return parseIdentified(b) ?? { k: "error", ...LOOKUP_ERROR.unrecognised };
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
  if (status === 404) {
    const d = b.discovery as { storeInternal?: boolean; providers?: IdentityBlock["providers"] } | undefined;
    return { k: "not_found", storeInternal: d?.storeInternal === true, providers: Array.isArray(d?.providers) ? d.providers.slice(0, 8) : undefined };
  }
  const code = ((b.error as { code?: string } | undefined)?.code ?? "") as string;
  return { k: "error", ...(LOOKUP_ERROR[code] ?? { message: "lookup.unavailable", retry: true }) };
}

/** Quick View state for one candidate; null when the source had no readable nutrition (the identity still stands). */
export function entryToCurrent(e: EntryView, opts: { confirmedByUser?: boolean } = {}): { current: Current; incomplete: boolean } | null {
  const r = e.record;
  if (!r) return null;
  if (r.k === "catalogue") return { current: catalogueToCurrent(r.product), incomplete: false };
  const product = r.product;
  const m = matchProduct({ barcode: product.barcode }, { id: `off:${product.barcode}`, barcode: product.barcode, name: product.name }, true);
  return {
    incomplete: r.status === "incomplete",
    current: {
      scanId: `off:${product.barcode}`,
      product,
      nutrients: r.nutrients,
      missingEssentials: r.missingEssentials,
      countriesTags: r.countriesTags,
      ingredients: r.ingredients,
      allergenTags: strings(r.allergenTags),
      tracesTags: strings(r.tracesTags),
      match: { ...m, ocr: null, ...(opts.confirmedByUser ? { status: "LIKELY_MATCH" as const, reasons: [...m.reasons, "confirmed_by_user"] } : {}) },
    },
  };
}

/** The product to open straight away: legacy "product" views, and an EXACT identified view with readable nutrition. */
export function asProduct(v: BarcodeView): { current: Current; incomplete: boolean } | null {
  if (v.k === "product") return { current: v.current, incomplete: v.incomplete };
  if (v.k !== "identified" || v.identity.verdict !== "exact") return null;
  return entryToCurrent(v.entries[v.identity.groups[0].lead]);
}

export const isCommunity = (p: Pick<CatalogueProduct, "provenance">) => p.provenance?.sourceType === "RAHASYA_COMMUNITY";

export function catalogueToCurrent(p: CatalogueProduct): Current {
  const community = isCommunity(p);
  return {
    // Community records keep their own id space: they are never mistaken for the curated catalogue.
    scanId: p.isSample ? p.id : community ? p.id : `cat:${p.id}`,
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
      dataSource: community ? "community" : "catalogue",
      barcode: p.barcode,
      retrievedAt: community ? (p.provenance?.retrievedAt ?? p.lastVerifiedAt) : p.lastVerifiedAt,
      category: p.category,
    },
    nutrients: p.nutrients,
    // With the packet's own "Contains …" statement, so every allergy check reads it (alertText).
    ingredients: alertText({ ingredients: p.ingredients, allergenStatement: p.allergensDeclared, mayContainStatement: null }),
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
/** Sample-mode search over the sample catalogue (the same matching and ranking as the server). */
export function searchLocal(products: CatalogueProduct[], q: string): CatalogueProduct[] {
  const parsed = parseQuery(q);
  return parsed.kind === "text" ? rankProducts(products, parsed).map((r) => r.product) : [];
}

// ---------- Quick View ----------
/** Lens rows for one hypothetical portion (no profile data): every value carries its provenance and formula. */
export function quickRows(records: NutrientRecord[], portion: Portion): LensRow[] {
  return familyLens(records, [{ profileId: "quick", displayName: "", isIllustrative: false, portion, targets: [] }])[0]?.rows ?? [];
}
/** "≈ 120–180 kcal": an estimate for this portion, with how far off it could be. Only estimated nutrients are listed. */
export function approxAmounts(records: NutrientRecord[], portion: Portion): Partial<Record<NutrientId, string>> {
  const est = records.filter((r) => r.source === "estimate" && r.declaredValue !== null);
  const at = (end: "low" | "high") => quickRows(est.map((r) => (r.range ? { ...r, declaredValue: r.range[end] } : r)), portion);
  const [low, high] = [at("low"), at("high")];
  return Object.fromEntries(
    low.flatMap((l, i) => (l.kind !== "calculated" ? [] : [[l.nutrientId, l.display === high[i].display ? `≈ ${l.display}` : `≈ ${l.display.slice(0, l.display.lastIndexOf(" "))}–${high[i].display}`]])),
  );
}
export const essentialRows = (rows: LensRow[]) => ESSENTIALS.map((id) => rows.find((r) => r.nutrientId === id)).filter((r): r is LensRow => !!r);

export type QuickSource = "photo" | "photo_read" | "web" | "other_pack" | "estimate" | "manual" | "open_food_facts" | "catalogue" | "catalogue_checked" | "community_agreed" | "community_single" | "community_conflict" | "community_admin" | "sample";
export function quickSource(c: Current, sample: boolean): QuickSource {
  if (sample) return "sample";
  switch (c.product.dataSource) {
    case "open_food_facts":
      return "open_food_facts";
    case "catalogue":
      // "double-checked from the packet" only for double-transcribed rows (0001 requires transcriber A, B and the date).
      return c.nutrients.some((n) => n.evidenceStatus === "double_transcribed") ? "catalogue_checked" : "catalogue";
    case "community": {
      const e = c.nutrients.find((n) => n.evidenceStatus.startsWith("community_"))?.evidenceStatus;
      return e === "community_agreed" || e === "community_single" || e === "community_admin" ? e : "community_conflict";
    }
    case "manual":
    case "web":
    case "other_pack":
    case "estimate":
      return c.product.dataSource;
    default:
      return c.nutrients.some((n) => n.source === "user_entry") ? "manual" : labelConfirmed(c.nutrients) ? "photo" : "photo_read";
  }
}
const USER_CHECKED: readonly NutrientRecord["extractionState"][] = ["user_confirmed", "corrected_by_user"];
/** Every value was confirmed or corrected by the user. One unchecked value and nothing may say "confirmed by you". */
export const labelConfirmed = (ns: NutrientRecord[]) => ns.some((n) => n.declaredValue !== null) && ns.every((n) => n.declaredValue === null || USER_CHECKED.includes(n.extractionState));

export type ProductBadge = "matched" | "label" | "estimated";
/** The three badges. Any other source is named instead: "Read from your label" would be untrue for it. */
export function badgeOf(src: QuickSource): ProductBadge | null {
  return src === "community_agreed" ? "matched" : src === "photo_read" || src === "photo" ? "label" : src === "estimate" || src === "other_pack" ? "estimated" : null;
}

/** Values that are not a record of this very product: they are never confirmed as "my packet", reported or ranked. */
export const notThisPacket = (p: Pick<ProductInfo, "dataSource">) => p.dataSource === "web" || p.dataSource === "other_pack" || p.dataSource === "estimate";
/** Web results are shown live with their link and never kept on the device. */
export const mayKeepCopy = (c: Pick<Current, "nutrients">) => !c.nutrients.some((n) => n.source === "web");

/** What every family check reads. One person's entry, a web page, another pack or an estimate may warn, never clear. */
export function fitInput(c: Pick<Current, "product" | "nutrients" | "ingredients" | "pack" | "allergenTags" | "tracesTags" | "finding">) {
  const oneSource = c.product.dataSource === "community" && !c.nutrients.some((n) => n.evidenceStatus === "community_agreed");
  const words = c.finding?.warn ?? { ingredients: alertText(c.pack, c.ingredients), allergenTags: c.allergenTags, tracesTags: c.tracesTags };
  return { ...words, clears: c.finding ? c.finding.clears : !oneSource && !notThisPacket(c.product), estimated: c.finding?.estimated ?? c.product.dataSource === "estimate" };
}

/** Family Lens and Compare need a persisted scan (live) or sample data; external records stay view-only in Phase 2. */
export function quickActions(c: Current, sample: boolean): { family: boolean; compare: boolean; concern: boolean } {
  const persisted = /^[0-9a-f-]{36}$/i.test(c.scanId);
  const fromPackage = c.nutrients.some((n) => n.source === "package_photo" || n.source === "user_correction" || n.source === "user_entry");
  const hasValues = c.nutrients.some((n) => n.declaredValue !== null);
  // Barcode (OFF) products: community comparison + on-device Family Lens. Catalogue records: on-device Family Lens.
  const off = c.product.dataSource === "open_food_facts" && !!c.product.barcode && hasValues;
  const catalogue = (c.product.dataSource === "catalogue" || c.product.dataSource === "community") && hasValues;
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
  if (c.scanId.startsWith("res:")) return { kind: "barcode", ref: c.scanId.slice(4) };
  if (c.scanId.startsWith("off:")) return { kind: "barcode", ref: c.scanId.slice(4) };
  if (c.scanId.startsWith("cat:")) return { kind: "catalogue", ref: c.scanId.slice(4) };
  if (c.scanId.startsWith("com:") && c.product.barcode) return { kind: "barcode", ref: c.product.barcode };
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
