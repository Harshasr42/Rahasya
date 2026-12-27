// RAHASYA community records (0007) → candidates. Read-only, public columns only (never contributor_id).
// Per identity key (barcode, pack, variant, market, preparation):
//   - the newest catalogue_version  → "community_agreed" (or "community_admin" when a field was chosen in review);
//   - else shared entries that disagree (any "conflict") → "community_conflict": NO values are shown;
//   - else the newest single entry   → "community_single" ("Shared by one RAHASYA user · not checked").
// Values are labelled external records (source "community"): calculable, never "confirmed", never mixed with OFF.
import Decimal from "decimal.js";
import { ProductCandidateZ, type NutritionStatus, type ProductCandidate } from "@/contracts/candidate";
import { canonicalGtin } from "@/products/normalise";
import type { CatalogueProduct } from "@/types/catalogue";
import type { EvidenceStatus, NutrientRecord } from "@/types/nutrition";
import type { ContribNutrient } from "@/catalogue/consensus";
import type { SourceAdapter } from "../productDiscovery";
import type { SourceHit } from "./types";
import { catalogueNutrition } from "./catalogue";

export const VERSION_SELECT = "id,version,barcode,pack_qty,pack_unit,variant_key,market,preparation,name,brand,variant,category_tags,basis,nutrients,value_sources,created_at";
/** Label text two people agreed on (0009). Only a published version carries it: one person's list proves nothing yet. */
export const VERSION_TEXT_SELECT = "ingredients_text,allergen_statement,may_contain_statement";
export const CONTRIBUTION_PUBLIC_SELECT = "id,barcode,pack_qty,pack_unit,variant_key,market,preparation,name,brand,variant,category_tags,nutrients,status,created_at";

type KeyCols = { barcode: string; pack_qty: number | string; pack_unit: "g" | "ml"; variant_key: string; market: "INDIA" | "OTHER" | "UNKNOWN"; preparation: "as_sold" | "prepared" };
export type VersionRow = KeyCols & { id: string; version: number; name: string; brand: string | null; variant: string | null; category_tags: string[] | null; basis: "community_agreement" | "admin"; nutrients: ContribNutrient[]; value_sources: Record<string, { basis: string; agreeing: number }>; created_at: string; ingredients_text?: string | null; allergen_statement?: string | null; may_contain_statement?: string | null };
export type ContributionRow = KeyCols & { id: string; name: string; brand: string | null; variant: string | null; category_tags: string[] | null; nutrients: ContribNutrient[]; status: "unconfirmed" | "conflict" | "agreed"; created_at: string };

const keyOf = (r: KeyCols) => [r.barcode, new Decimal(r.pack_qty).toString(), r.pack_unit, r.variant_key, r.market, r.preparation].join("|");

function records(id: string, nutrients: ContribNutrient[], evidence: EvidenceStatus, pack: { qty: string; unit: "g" | "ml" }, at: string): NutrientRecord[] {
  return nutrients.map((n) => ({
    nutrientId: n.nutrientId,
    printedName: n.nutrientId,
    declaredValue: n.value,
    declaredUnit: n.unit,
    basis: n.basis,
    servingQty: null,
    servingUnit: null,
    netQty: pack.qty,
    netUnit: pack.unit,
    piecesPerServing: null,
    pieceWeight: null,
    normalised: null,
    source: "community",
    extractionState: "external_record",
    evidenceStatus: evidence,
    unavailableReason: null,
    productId: id,
    variantId: id,
    capturedAt: at,
  }));
}

function product(id: string, r: KeyCols & { name: string; brand: string | null; variant: string | null; category_tags: string[] | null }, evidence: EvidenceStatus, nutrients: NutrientRecord[], at: string): CatalogueProduct {
  return {
    id,
    name: r.name,
    brand: r.brand ?? "",
    variant: r.variant ?? "",
    netQty: new Decimal(r.pack_qty).toString(),
    netUnit: r.pack_unit,
    barcode: r.barcode,
    category: r.category_tags?.[0] ?? "",
    servingQty: null,
    servingUnit: null,
    ingredients: null,
    allergensDeclared: null,
    fssaiLicence: null,
    evidenceStatus: evidence,
    lastVerifiedAt: at.slice(0, 10),
    recallStatus: "not_checked_by_app",
    nutrients,
    isSample: false,
    categoryTags: r.category_tags ?? [],
    countriesTags: [],
    provenance: { sourceType: "RAHASYA_COMMUNITY", recordId: id, url: null, retrievedAt: at, market: r.market },
  };
}

/** One record per identity key, newest version first; pure (tested). */
export function communityProducts(versions: VersionRow[], contributions: ContributionRow[]): CatalogueProduct[] {
  const out = new Map<string, CatalogueProduct>();
  for (const v of [...versions].sort((a, b) => b.version - a.version)) {
    const k = keyOf(v);
    if (out.has(k)) continue;
    const evidence: EvidenceStatus = Object.values(v.value_sources ?? {}).some((s) => s.basis === "admin") ? "community_admin" : "community_agreed";
    const pack = { qty: new Decimal(v.pack_qty).toString(), unit: v.pack_unit };
    out.set(k, {
      ...product(`com:v:${v.id}`, v, evidence, records(`com:v:${v.id}`, v.nutrients, evidence, pack, v.created_at), v.created_at),
      ingredients: v.ingredients_text ?? null,
      allergensDeclared: [v.allergen_statement, v.may_contain_statement].filter(Boolean).join(". ") || null,
    });
  }
  const byKey = new Map<string, ContributionRow[]>();
  for (const c of contributions) byKey.set(keyOf(c), [...(byKey.get(keyOf(c)) ?? []), c]);
  for (const [k, list] of byKey) {
    if (out.has(k)) continue;
    const newest = [...list].sort((a, b) => b.created_at.localeCompare(a.created_at) || a.id.localeCompare(b.id))[0];
    const pack = { qty: new Decimal(newest.pack_qty).toString(), unit: newest.pack_unit };
    if (list.some((c) => c.status === "conflict")) out.set(k, product(`com:c:${newest.id}`, newest, "community_conflict", [], newest.created_at));
    else out.set(k, product(`com:c:${newest.id}`, newest, "community_single", records(`com:c:${newest.id}`, newest.nutrients, "community_single", pack, newest.created_at), newest.created_at));
  }
  return [...out.values()];
}

export function communityCandidate(p: CatalogueProduct): ProductCandidate | null {
  const parsed = ProductCandidateZ.safeParse({
    source: "rahasya_community",
    sourceId: p.id,
    sourceUrl: null,
    retrievedAt: p.provenance?.retrievedAt ?? null,
    barcode: p.barcode,
    brand: p.brand || null,
    name: p.name || null,
    variant: p.variant || null,
    packQty: p.netQty,
    packUnit: p.netUnit,
    packCount: null,
    packText: null,
    manufacturer: null,
    market: p.provenance?.market ?? "UNKNOWN",
    countriesTags: [],
    categoryTags: p.categoryTags?.slice(0, 60) ?? [],
    imageUrl: null,
    isSample: false,
    evidence: "community",
  });
  return parsed.success ? parsed.data : null;
}

/** A community record with usable values that the community AGREED on (not a single entry, not a conflict). */
export const isAgreedCommunity = (p: CatalogueProduct) => (p.evidenceStatus === "community_agreed" || p.evidenceStatus === "community_admin") && p.nutrients.some((n) => n.declaredValue !== null);

export interface CommunityDb {
  from(table: "catalogue_versions" | "contributions"): {
    select(cols: string): { eq(col: "barcode", v: string): PromiseLike<{ data: unknown[] | null; error: unknown }> };
  };
}

export function createCommunityAdapter(getDb: () => CommunityDb | null): SourceAdapter<SourceHit> {
  return {
    id: "rahasya_community",
    priority: 1,
    accepts: "gtin",
    async lookup(code) {
      const db = getDb();
      const gtin = canonicalGtin(code);
      if (!db) return { kind: "not_configured" };
      if (!gtin) return { kind: "not_found" };
      const versions = async () => {
        const r = await db.from("catalogue_versions").select(`${VERSION_SELECT},${VERSION_TEXT_SELECT}`).eq("barcode", gtin);
        // Before 0009 the text columns are not there: read the versions without them.
        return (r.error as { code?: string } | null)?.code === "42703" ? db.from("catalogue_versions").select(VERSION_SELECT).eq("barcode", gtin) : r;
      };
      const [v, c] = await Promise.all([versions(), db.from("contributions").select(CONTRIBUTION_PUBLIC_SELECT).eq("barcode", gtin)]);
      // A table that is not migrated yet means this source is simply not there.
      const missing = (e: unknown) => !!e && ["42P01", "PGRST205"].includes((e as { code?: string }).code ?? "");
      if (missing(v.error) || missing(c.error)) return { kind: "not_configured" };
      if (v.error || c.error) return { kind: "unavailable" };
      // Stored as the 14-digit canonical GTIN; shown as the code that was scanned (the same product).
      const products = communityProducts((v.data ?? []) as VersionRow[], (c.data ?? []) as ContributionRow[]).map((p) => ({ ...p, barcode: code }));
      if (!products.length) return { kind: "not_found" };
      const candidates = products.map(communityCandidate);
      if (candidates.some((x) => x === null)) return { kind: "unavailable" };
      const nutrition: NutritionStatus = products.every((p) => p.evidenceStatus === "community_conflict") ? "none" : catalogueNutrition(products.filter((p) => p.evidenceStatus !== "community_conflict"));
      return { kind: "found", payload: { candidates: candidates as ProductCandidate[], nutrition, detail: { k: "catalogue", products } }, sourceRef: null, retrievedAt: null, cached: false };
    },
  };
}
