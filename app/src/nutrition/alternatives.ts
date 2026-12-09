// Evidence-labelled alternatives — doc 04 §3–§4 (T-31). Deterministic; candidates come ONLY from the catalogue.
import Decimal from "decimal.js";
import type { CatalogueProduct } from "@/types/catalogue";
import { EVIDENCE_RANK, NUTRIENT_IDS, type NutrientId, type NutrientRecord, type QtyUnit } from "@/types/nutrition";
import { calculate, isCalculable, type CalcOk } from "./engine";
import { formatNutrient, type DisplayUnit } from "./format";
import { isSuspicious } from "./sanity";
import { identityGaps, marketOf } from "./identity";
import { validateProduct } from "./fieldValidation";
import { assessComparability } from "./comparability";
import { COMPARE_CONFIG } from "./compareConfig";
import { evaluateProfiles, type Profile } from "./multiNutrient";
import { assess, type Assessment } from "./recommendation";

export const DEFAULT_COMPARE: NutrientId[] = ["total_sugars", "sodium", "saturated_fat"];
export const FRESHNESS_DAYS = 180;

/** Comparison objectives and their direction. Only goals the original's data supports are offered (availableGoals). */
export const GOAL_DIRECTION = {
  total_sugars: "lower",
  added_sugars: "lower",
  sodium: "lower",
  protein: "higher",
  saturated_fat: "lower",
  fibre: "higher",
} as const satisfies Partial<Record<NutrientId, "lower" | "higher">>;
export type Goal = keyof typeof GOAL_DIRECTION;
export const GOALS = Object.keys(GOAL_DIRECTION) as Goal[];
export const isGoal = (x: unknown): x is Goal => typeof x === "string" && x in GOAL_DIRECTION;

/** Goals whose value on the original can actually enter a calculation (confirmed/trusted, declared, basis known). */
export function availableGoals(nutrients: NutrientRecord[]): Goal[] {
  return GOALS.filter((g) => nutrients.some((n) => n.nutrientId === g && isCalculable(n) === null));
}

/** Physical dimension a record's basis is expressed in: per 100 g → g, per 100 ml → ml, serving/pack → their unit. */
export function basisDimension(r: Pick<NutrientRecord, "basis" | "servingUnit" | "netUnit">): QtyUnit | null {
  switch (r.basis) {
    case "per_100g":
      return "g";
    case "per_100ml":
      return "ml";
    case "per_serving":
      return r.servingUnit;
    case "per_pack":
      return r.netUnit;
    default:
      return null;
  }
}

/** Candidates are curated (catalogue, ≥ double-transcribed) or community (Open Food Facts). Never mixed in one rank. */
export type CandidateGroup = "curated" | "community";
export const groupOf = (p: CatalogueProduct): CandidateGroup | null => {
  if (p.evidenceStatus === "external_community") return p.nutrients.every((n) => n.source === "open_food_facts") ? "community" : null;
  return EVIDENCE_RANK[p.evidenceStatus] >= EVIDENCE_RANK.double_transcribed || p.isSample ? "curated" : null;
};

export interface OriginalProduct {
  id: string;
  name: string | null;
  brand: string | null;
  variant: string | null;
  category: string | null;
  barcode?: string | null;
  nutrients: NutrientRecord[];
  isSample?: boolean;
  /** Full category tags and country tags when known (Open Food Facts). */
  categoryTags?: string[];
  countriesTags?: string[];
}

export interface Comparison {
  nutrientId: NutrientId;
  original: { value: Decimal; display: string; unit: string | null };
  alternative: { value: Decimal; display: string; unit: string | null };
}

export interface Candidate {
  product: CatalogueProduct;
  group: CandidateGroup;
  goal: Comparison;
  tradeOffs: Comparison[];
  stale: boolean;
  noAllergenClaim: boolean;
  conflicts: string[];
  /** Deterministic verdict: comparability, validation, per-nutrient states and the recommendation class. */
  assessment: Assessment;
}

export type RejectReason =
  | "E1_identity"
  | "E2_variant_pack"
  | "E3_goal_not_declared"
  | "E4_no_comparable_portion"
  | "E5_ingredients"
  /** SANITY_V1 flagged the record (e.g. 0 g sugars with sugar as the first ingredient): shown, never ranked. */
  | "data_suspicious"
  | "E6_allergen"
  | "E8_evidence"
  | "E10_not_better"
  | "E11_same_product"
  | "category"
  | "sample_mix"
  | "basis_mismatch"
  | "unit_mismatch"
  /** Unrelated food groups. */
  | "not_comparable"
  /** Dry mix against ready-to-eat. */
  | "preparation_differs";

export type AlternativesResult =
  | { status: "ok"; candidates: Candidate[]; rejected: { id: string; reason: RejectReason }[] }
  | { status: "none"; rejected: { id: string; reason: RejectReason }[]; identityMismatch?: boolean; /** The original is not identified well enough: ask the user to confirm it first. */ needsIdentity?: boolean };

export interface AlternativeQuery {
  original: OriginalProduct;
  catalogue: CatalogueProduct[];
  goal: Goal;
  /** The user's selected portion of the original, as a physical amount (comparable portion). */
  portion: { value: string; unit: QtyUnit };
  /** A declared allergen restriction on the profile (E6). */
  allergenRestriction?: string | null;
  /** The barcode actually scanned (TC-ALT-05). */
  scannedBarcode?: string | null;
  today?: Date;
}

const same = (a: string | null | undefined, b: string | null | undefined) =>
  !!a && !!b && a.trim().toLowerCase() === b.trim().toLowerCase();

/**
 * First record of a nutrient that can be calculated at the portion. Only records whose basis is in the portion's own
 * physical dimension are considered: per 100 g ↔ g only, per 100 ml ↔ ml only — never across.
 */
export function amountAt(
  nutrients: NutrientRecord[],
  id: NutrientId,
  portion: AlternativeQuery["portion"],
): CalcOk | "not_declared" | "not_comparable" | "basis_mismatch" {
  const rows = nutrients.filter((n) => n.nutrientId === id);
  if (!rows.length || rows.every((r) => r.declaredValue === null)) return "not_declared";
  const sameDim = rows.filter((r) => r.declaredValue !== null && basisDimension(r) === portion.unit);
  if (!sameDim.length) return "basis_mismatch";
  for (const r of sameDim) {
    const c = calculate(r, { kind: "quantity", value: portion.value, unit: portion.unit });
    if (!c.blocked) return c;
  }
  return "not_comparable";
}

const shown = (c: CalcOk) => ({ value: c.value, display: formatNutrient(c.value, c.unit as DisplayUnit), unit: c.unit });

/** Compare at display precision so a "trade-off" or "improvement" is always visible on screen. */
function displayNumber(c: CalcOk): Decimal {
  const d = c.unit === "g" ? c.value.toDecimalPlaces(1, Decimal.ROUND_HALF_UP) : c.value.toDecimalPlaces(0, Decimal.ROUND_HALF_UP);
  return d;
}

function sameUnit(a: CalcOk, b: CalcOk): boolean {
  return a.unit === b.unit;
}

/** TC-ALT-05: a catalogue record that claims the scanned identity but carries a different barcode. */
export function identityMismatch(original: OriginalProduct, catalogue: CatalogueProduct[], scannedBarcode?: string | null): boolean {
  if (!scannedBarcode) return false;
  return catalogue.some(
    (p) => same(p.name, original.name) && same(p.brand, original.brand) && same(p.variant, original.variant) && !!p.barcode && p.barcode !== scannedBarcode,
  );
}

export function findAlternatives(q: AlternativeQuery): AlternativesResult {
  const rejected: { id: string; reason: RejectReason }[] = [];
  if (identityMismatch(q.original, q.catalogue, q.scannedBarcode)) return { status: "none", rejected, identityMismatch: true };
  const named = !!q.original.name?.trim() && !!q.original.brand?.trim();
  if (!named && !q.original.barcode && !q.scannedBarcode) return { status: "none", rejected, needsIdentity: true };

  const orig = amountAt(q.original.nutrients, q.goal, q.portion);
  if (typeof orig === "string") return { status: "none", rejected };
  const higher = GOAL_DIRECTION[q.goal] === "higher";

  const today = q.today ?? new Date();
  const candidates: (Candidate & { improvement: Decimal; completeness: number })[] = [];
  const originalValidation = validateProduct({ nutrients: q.original.nutrients, evidence: q.original.nutrients[0]?.evidenceStatus }).status;
  const originalTags = q.original.categoryTags?.length ? q.original.categoryTags : q.original.category ? [q.original.category] : [];
  const profileAt = (ns: NutrientRecord[]): Profile =>
    Object.fromEntries(
      NUTRIENT_IDS.filter((id) => ns.some((n) => n.nutrientId === id)).map((id) => {
        const a = amountAt(ns, id, q.portion);
        return [id, typeof a === "string" ? null : a.value];
      }),
    );
  const originalProfile = profileAt(q.original.nutrients);
  const goalAmt = (c: CalcOk) => displayNumber(c);

  for (const p of q.catalogue) {
    const reject = (reason: RejectReason) => rejected.push({ id: p.id, reason });
    // Samples and real records never mix; samples only appear against a sample original (fixture mode).
    if (p.isSample !== Boolean(q.original.isSample)) {
      reject("sample_mix");
      continue;
    }
    // Exact category match (controlled vocabulary / OFF tags); a missing category never matches.
    if (!q.original.category || p.category !== q.original.category) {
      reject("category");
      continue;
    }
    // The same product in another pack or listing is not an alternative (same brand + same name, any variant).
    if (p.id === q.original.id || (same(p.name, q.original.name) && (same(p.brand, q.original.brand) || !p.brand?.trim() || !q.original.brand?.trim()))) {
      reject("E11_same_product");
      continue;
    }
    if (!p.name?.trim() || !p.brand?.trim() || !p.variant?.trim()) {
      reject("E1_identity");
      continue;
    }
    if (!p.netQty || !p.netUnit) {
      reject("E2_variant_pack");
      continue;
    }
    if (!p.ingredients?.trim()) {
      reject("E5_ingredients");
      continue;
    }
    if (isSuspicious(p.nutrients, p.ingredients)) {
      reject("data_suspicious");
      continue;
    }
    const candidateTags = p.categoryTags?.length ? p.categoryTags : p.category ? [p.category] : [];
    const comparability = assessComparability(originalTags, candidateTags, { original: q.original.name, candidate: p.name });
    if (comparability.status === "NOT_COMPARABLE") {
      reject(comparability.reason === "preparation_differs" ? "preparation_differs" : "not_comparable");
      continue;
    }
    const noAllergenInfo = !p.allergensDeclared?.trim();
    if (noAllergenInfo && q.allergenRestriction) {
      reject("E6_allergen");
      continue;
    }
    const group = groupOf(p);
    if (!group) {
      reject("E8_evidence");
      continue;
    }
    const alt = amountAt(p.nutrients, q.goal, q.portion);
    if (alt === "not_declared") {
      reject("E3_goal_not_declared");
      continue;
    }
    if (alt === "basis_mismatch") {
      reject("basis_mismatch");
      continue;
    }
    if (alt === "not_comparable") {
      reject("E4_no_comparable_portion");
      continue;
    }
    if (!sameUnit(orig, alt)) {
      reject("unit_mismatch");
      continue;
    }
    const better = higher ? goalAmt(alt).gt(goalAmt(orig)) : goalAmt(alt).lt(goalAmt(orig));
    if (!better) {
      reject("E10_not_better");
      continue;
    }

    const tradeOffs: Comparison[] = [];
    const compareIds = new Set<NutrientId>([...DEFAULT_COMPARE, ...p.nutrients.map((n) => n.nutrientId)]);
    compareIds.delete(q.goal);
    let completeness = 0;
    for (const id of compareIds) {
      const a = amountAt(p.nutrients, id, q.portion);
      const o = amountAt(q.original.nutrients, id, q.portion);
      if (typeof a === "string" || typeof o === "string" || !sameUnit(a, o)) continue;
      completeness++;
      // A trade-off is a change in the less-wanted direction: more of a "lower" nutrient, less protein or fibre.
      const worse = COMPARE_CONFIG.direction[id] === "higher" ? displayNumber(a).lt(displayNumber(o)) : displayNumber(a).gt(displayNumber(o));
      if (worse) tradeOffs.push({ nutrientId: id, original: shown(o), alternative: shown(a) });
    }
    const mo = marketOf(q.original.countriesTags);
    const mc = marketOf(p.countriesTags);
    const assessment = assess({
      comparability,
      originalValidation,
      candidateValidation: validateProduct({ nutrients: p.nutrients, ingredients: p.ingredients, conflicts: p.conflicts, evidence: p.evidenceStatus }).status,
      candidateIdentityComplete: identityGaps({ name: p.name, brand: p.brand, variant: p.variant, packQty: p.netQty, packUnit: p.netUnit }).length === 0,
      marketMismatch: mo !== "UNKNOWN" && mc !== "UNKNOWN" && mo !== mc,
      sameBasis: sameUnit(orig, alt),
      evaluation: evaluateProfiles(originalProfile, profileAt(p.nutrients)),
    });
    const ageDays = (today.getTime() - new Date(p.lastVerifiedAt).getTime()) / 86_400_000;
    candidates.push({
      product: p,
      group,
      goal: { nutrientId: q.goal, original: shown(orig), alternative: shown(alt) },
      tradeOffs,
      stale: ageDays > FRESHNESS_DAYS,
      noAllergenClaim: noAllergenInfo,
      conflicts: p.conflicts ?? [],
      assessment,
      improvement: higher ? alt.value.minus(orig.value) : orig.value.minus(alt.value),
      completeness,
    });
  }

  if (!candidates.length) return { status: "none", rejected };
  // Curated records always rank above community records; within a group: improvement, fewer trade-offs, completeness.
  const rankGroup = (g: CandidateGroup) => (g === "curated" ? 0 : 1);
  // Only VERIFIED_BETTER candidates are ranked as options; trade-off / insufficient ones follow and are never a winner.
  const rankClass = (c: Candidate) => (c.assessment.eligible ? 0 : c.assessment.class === "MIXED_NUTRITIONAL_TRADE_OFF" ? 1 : 2);
  candidates.sort(
    (a, b) =>
      rankClass(a) - rankClass(b) ||
      rankGroup(a.group) - rankGroup(b.group) ||
      b.improvement.cmp(a.improvement) ||
      a.tradeOffs.length - b.tradeOffs.length ||
      b.completeness - a.completeness,
  );
  // Drop the internal ranking fields from the public result.
  const strip = (c: Candidate & { improvement?: Decimal; completeness?: number }): Candidate => {
    const out = { ...c };
    delete out.improvement;
    delete out.completeness;
    return out;
  };
  return { status: "ok", candidates: candidates.map(strip), rejected };
}
