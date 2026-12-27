// Layer 1: what RAHASYA already has. Exact barcode records come from the existing discovery; this file turns them into
// layer results and finds the same product in another pack size. A barcode only says "same company", so another pack is
// looked for once a brand and name are known, and must match on brand, name AND flavour. If the packs found contradict
// each other, none is used.
import { catalogueToCurrent } from "@/lib/productView";
import type { OffMapped } from "@/lib/off/mapper";
import { compareNutrient } from "@/nutrition/labelVerify";
import { isSuspicious } from "@/nutrition/sanity";
import { canonicalGtin, tokens } from "@/products/normalise";
import type { Discovery } from "@/products/productDiscovery";
import { entryRecord } from "@/products/response";
import { withinOneEdit } from "@/products/search";
import type { SourceHit } from "@/products/sources/types";
import type { CatalogueProduct } from "@/types/catalogue";
import type { NutrientRecord } from "@/types/nutrition";
import type { LayerResult } from "../merger";
import type { Origin } from "../schema";

const hasValue = (rows: NutrientRecord[]) => rows.some((n) => n.declaredValue !== null);

function originOf(p: CatalogueProduct): Origin {
  if (p.evidenceStatus === "community_agreed") return "matched_people";
  return p.evidenceStatus.startsWith("community_") ? "one_person" : "catalogue";
}

/** The records of an EXACT identification. Anything less sure goes to the user's "is this your product?" step first. */
export function exactLayers(d: Discovery<SourceHit>): LayerResult[] {
  if (d.kind !== "found" || d.verdict !== "exact") return [];
  return d.groups[0].members.flatMap((i): LayerResult[] => {
    const e = d.entries[i];
    const r = entryRecord(e.hit, e.candidate);
    const name = { name: e.candidate.name, brand: e.candidate.brand };
    if (!r) return [{ layer: 2, origin: "open_food_facts", product: name, nutrients: [], ingredients: null }];
    if (r.k === "off") return [{ layer: 2, origin: "open_food_facts", product: r.product, nutrients: r.nutrients, ingredients: r.ingredients, allergenTags: r.allergenTags, tracesTags: r.tracesTags }];
    if (r.product.isSample) return [];
    const c = catalogueToCurrent(r.product);
    const origin = originOf(r.product);
    return [{ layer: 1, origin, product: c.product, nutrients: c.nutrients, ingredients: c.ingredients ?? null, ...(origin === "matched_people" ? { people: 2 } : {}) }];
  });
}

// ---------------------------------------------------------------- another pack size
export interface Wanted {
  barcode: string | null;
  brand: string | null;
  name: string | null;
  /** Flavour as printed on the pack. */
  variant?: string | null;
}
export interface PackCandidate {
  barcode: string | null;
  brand: string | null;
  name: string | null;
  variant: string | null;
  pack: string | null;
  sameCompany: boolean;
  nutrients: NutrientRecord[];
  ingredients: string | null;
  allergenTags: string[];
  tracesTags: string[];
  servingQty?: string | null;
  servingUnit?: "g" | "ml" | null;
}

/** Words that name the kind of food, not which one: "Marie Gold" and "Marie Gold Biscuits" are one product. */
const KIND = new Set(["biscuit", "biscuits", "cookie", "cookies", "chips", "noodles", "pack", "the", "and", "with", "flavour", "flavoured", "flavor", "flavored"]);
const PACK_WORD = /^(\d+(\.\d+)?)?(g|gm|gms|kg|ml|l|ltr|rs)?$/;
const sameWord = (a: string, b: string) => a === b || (a.length >= 5 && b.length >= 5 && withinOneEdit(a, b));

function nameWords(p: { brand: string | null; name: string | null; variant?: string | null }): string[] {
  const brand = tokens(p.brand);
  return [...new Set(tokens(`${p.name ?? ""} ${p.variant ?? ""}`))].filter((w) => !brand.some((b) => sameWord(b, w)) && !KIND.has(w) && !PACK_WORD.test(w));
}
export function sameProduct(a: Wanted, b: PackCandidate): boolean {
  const [ba, bb] = [tokens(a.brand), tokens(b.brand)];
  if (!ba.length || ba.length !== bb.length || !ba.every((w, i) => sameWord(w, bb[i]))) return false;
  const [na, nb] = [nameWords(a), nameWords(b)];
  // Nothing but the brand and a kind of food ("Boost" by Boost, "Haldiram's Chips"): the kind decides.
  if (!na.length && !nb.length) return tokens(a.name).join() === tokens(b.name).join();
  // Exact words here: one letter can be another flavour.
  return na.length === nb.length && na.every((w) => nb.includes(w));
}

const contradict = (a: NutrientRecord[], b: NutrientRecord[]) =>
  a.some((x) => {
    const y = b.find((n) => n.nutrientId === x.nutrientId && n.declaredValue !== null);
    return !!y && x.declaredValue !== null && compareNutrient(x.nutrientId, x, y).status === "USER_VERIFICATION_REQUIRED";
  });

/** The same product in another pack, relabelled as such; null when there is none or the packs do not agree. */
export function otherPack(want: Wanted, candidates: PackCandidate[]): LayerResult | null {
  if (!want.brand?.trim() || !want.name?.trim()) return null;
  const own = want.barcode ? canonicalGtin(want.barcode) : null;
  const fit = candidates.filter((c) => hasValue(c.nutrients) && !(own && c.barcode && canonicalGtin(c.barcode) === own) && sameProduct(want, c) && !isSuspicious(c.nutrients, c.ingredients));
  if (!fit.length || fit.some((a, i) => fit.slice(i + 1).some((b) => contradict(a.nutrients, b.nutrients)))) return null;
  const filled = (c: PackCandidate) => c.nutrients.filter((n) => n.declaredValue !== null).length + (c.ingredients ? 1 : 0);
  const best = [...fit].sort((a, b) => filled(b) - filled(a) || Number(b.sameCompany) - Number(a.sameCompany))[0];
  const union = (k: "allergenTags" | "tracesTags") => [...new Set(fit.flatMap((c) => c[k]))];
  return {
    layer: 1,
    origin: "other_pack",
    product: { servingQty: best.servingQty ?? null, servingUnit: best.servingUnit ?? null },
    // This pack's own size is unknown here: the other pack's must not be used for "whole pack" amounts.
    nutrients: best.nutrients.map((n) => ({ ...n, netQty: null, netUnit: null, source: "other_pack", evidenceStatus: "other_pack", extractionState: n.declaredValue === null ? n.extractionState : "external_record" })),
    ingredients: [...new Set(fit.map((c) => c.ingredients).filter(Boolean))].join(". ") || null,
    allergenTags: union("allergenTags"),
    tracesTags: union("tracesTags"),
    ...(best.pack ? { fromPack: best.pack } : {}),
  };
}

/** A row of find_cached_products() (0009). */
export function packFromCache(row: { key: string; payload: unknown; same_company: boolean }): PackCandidate | null {
  const d = (row.payload as { data?: OffMapped | null } | null)?.data;
  if (!d?.product || !Array.isArray(d.nutrients)) return null;
  const p = d.product;
  return {
    barcode: row.key, brand: p.brand, name: p.name, variant: null, pack: p.netQty && p.netUnit ? `${p.netQty} ${p.netUnit}` : p.variant, sameCompany: row.same_company,
    nutrients: d.nutrients, ingredients: d.ingredients ?? null, allergenTags: d.allergenTags ?? [], tracesTags: d.tracesTags ?? [], servingQty: p.servingQty, servingUnit: p.servingUnit,
  };
}
export function packFromCatalogue(p: CatalogueProduct): PackCandidate | null {
  if (p.isSample) return null;
  return { barcode: p.barcode, brand: p.brand, name: p.name, variant: p.variant, pack: `${p.netQty} ${p.netUnit}`, sameCompany: false, nutrients: p.nutrients, ingredients: catalogueToCurrent(p).ingredients ?? null, allergenTags: [], tracesTags: [], servingQty: p.servingQty, servingUnit: p.servingUnit };
}
