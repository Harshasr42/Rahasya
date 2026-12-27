// "Who is this for?" (F1). Pure and deterministic; runs on the device, so family data never leaves it.
// One state per member from the label information only:
// - avoid: one of the member's allergen groups is present / may be present, or an ingredient does not fit their diet
// - check: the label cannot answer (no ingredient list), the label contradicts itself, a nutrient the member has a
//   limit for is not declared, or today so far + this portion goes over that member's own limit
// - fits: nothing found in the label information (never "safe")
// Limits come only from resolveReference (the member's own number or a cited WHO value); no threshold is invented.
// Child flags (F3) are Check, never Avoid, and each names its source (src/data/refs/childRefs.ts).
import Decimal from "decimal.js";
import { CAFFEINE_TERMS, CHILD_SWEETENER_INS, CHILD_SWEETENERS, NON_SUGAR_SWEETENER_INS, NON_SUGAR_SWEETENERS } from "@/data/refs/childRefs";
import { SUGAR_ALIASES } from "@/data/refs/sugarAliases";
import { allergenAlerts, decodeIngredients, dietAlert, hits, labelParts, type AlertResult, type DietRule } from "@/nutrition/labelIntel";
import type { SanityResult } from "@/nutrition/sanity";
import { resolveReference, type ResolvedReference } from "@/nutrition/references";
import { isChildBand, TRACKED, type Allergen, type LoggedAmount, type Member, type TrackedNutrient } from "./model";
import type { DayTotal } from "./totals";

export type FitState = "avoid" | "check" | "fits";
/**
 * - label_warning: the label's own "not recommended for children / infants" words
 * - sweetener: a sweetener FSSAI requires "Not recommended for children" for (L&D 2020, Schedule II)
 * - caffeine: caffeine listed (L&D 2020, Schedule II: "CONTAINS CAFFEINE")
 * - under2_sweetener / under2_sugar: WHO complementary feeding guideline 2023, Recommendation 5 (6–23 months)
 */
export type ChildFlag = "label_warning" | "sweetener" | "caffeine" | "under2_sweetener" | "under2_sugar";
type FitMember = Pick<Member, "id" | "name" | "ageBand" | "diet" | "allergens" | "references" | "age">;
export type FitReason =
  | { kind: "allergen"; group: Allergen; state: "present" | "may_contain"; evidence: string[] }
  | { kind: "diet"; diet: DietRule; state: "present"; evidence: string[] }
  | { kind: "diet_may_contain"; diet: DietRule; evidence: string[] }
  | { kind: "label_inconsistent" }
  | { kind: "child"; flag: ChildFlag; evidence: string[] }
  | { kind: "over_limit"; nutrientId: TrackedNutrient; today: string | null; portion: string; total: string; ref: ResolvedReference }
  /** Nothing was found, but not in a trusted record of this very product. */
  | { kind: "not_this_label" }
  | { kind: "no_ingredients"; about: "allergen" | "diet" }
  | { kind: "not_declared"; nutrientId: TrackedNutrient; ref: ResolvedReference };

export interface MemberFit {
  memberId: string;
  name: string;
  state: FitState;
  /** Most important first; reasons[0] is the one sentence shown. */
  reasons: FitReason[];
}

export interface FitProduct {
  ingredients?: string | null;
  allergenTags?: string[] | null;
  tracesTags?: string[] | null;
  sanity: Pick<SanityResult, "state"> | null;
  /** false: the words come from a web page, another pack or one person's entry. They may warn, never clear. */
  clears?: boolean;
  /** Estimated amounts are never held against a member's limit. */
  estimated?: boolean;
  /** This portion's amounts (amountsFor). */
  amounts: Record<TrackedNutrient, LoggedAmount>;
}

const DIET_RULES: readonly string[] = ["veg", "egg", "jain", "vegan"];
const isLimit = (r: ResolvedReference) => r.type === "upper_limit" || r.type === "personal_limit";
const ORDER: Record<FitReason["kind"], number> = { allergen: 0, diet: 1, label_inconsistent: 2, child: 3, over_limit: 4, diet_may_contain: 5, no_ingredients: 6, not_this_label: 7, not_declared: 8 };
const AVOID: readonly FitReason["kind"][] = ["allergen", "diet"];

const CHILD_WARNING = /not\s+(?:recommended|suitable|meant|intended)\s+for\s+(?:young\s+)?(children|kids|infants)[^.;]*/gi;
const SUGAR_TERMS = SUGAR_ALIASES.filter((s) => s !== "maltodextrin");

/** Child flags from the ingredient text (and declared added sugar). Ages are whole years; under 2 needs a known age. */
function childFlags(p: FitProduct, m: FitMember): FitReason[] {
  const age = m.age ?? null;
  const child = isChildBand(m.ageBand) || (age !== null && age < 18);
  if (!child || !p.ingredients?.trim()) return [];
  const under2 = age !== null && age < 2;
  const out: FitReason[] = [];
  for (const w of p.ingredients.matchAll(CHILD_WARNING)) {
    const infants = w[1].toLowerCase() === "infants";
    if (!infants || (age !== null && age < 1)) out.push({ kind: "child", flag: "label_warning", evidence: [w[0].trim()] });
  }
  const main = labelParts(p.ingredients)?.main ?? "";
  const ins = (decodeIngredients(p.ingredients)?.lines ?? []).map((l) => l.ins).filter((c): c is string => !!c);
  // "acesulfame potassium" also hits "acesulfame": keep only the longest words.
  const longest = (xs: string[]) => xs.filter((x) => !xs.some((y) => y !== x && y.includes(x)));
  const withIns = (names: string[], codes: readonly string[]) => [...new Set([...longest(names), ...ins.filter((c) => codes.includes(c)).map((c) => `INS ${c}`)])];

  const nss = withIns(hits(main, NON_SUGAR_SWEETENERS), NON_SUGAR_SWEETENER_INS);
  const childSweet = withIns(hits(main, CHILD_SWEETENERS), CHILD_SWEETENER_INS);
  if (under2 && nss.length) out.push({ kind: "child", flag: "under2_sweetener", evidence: nss });
  else if (childSweet.length) out.push({ kind: "child", flag: "sweetener", evidence: childSweet });
  const caffeine = longest(hits(main, CAFFEINE_TERMS));
  if (caffeine.length) out.push({ kind: "child", flag: "caffeine", evidence: caffeine });
  if (under2) {
    const sugars = hits(main, SUGAR_TERMS);
    const added = p.amounts.added_sugars?.value;
    if (!sugars.length && added && new Decimal(added).gt(0)) sugars.push("added sugars");
    if (sugars.length) out.push({ kind: "child", flag: "under2_sugar", evidence: sugars });
  }
  return out;
}

/** One member. `today` is that member's day totals (dayTotals); omit it to judge this portion alone.
 *  `limits: false` keeps to what the label says: a whole pack is not a day's portion (basket check). */
export function memberFit(p: FitProduct, m: FitMember, today?: Record<TrackedNutrient, DayTotal>, alerts: AlertResult[] = allergenAlerts(p), opts: { limits?: boolean } = {}): MemberFit {
  const reasons: FitReason[] = [];

  let allergenUnknown = false;
  for (const g of m.allergens) {
    const a = alerts.find((x) => x.id === g);
    if (!a) continue;
    if (a.state === "present" || a.state === "may_contain") reasons.push({ kind: "allergen", group: g, state: a.state, evidence: a.evidence });
    else if (a.state === "insufficient") allergenUnknown = true;
  }
  if (p.clears === false && !allergenUnknown) reasons.push({ kind: "not_this_label" });
  if (allergenUnknown) reasons.push({ kind: "no_ingredients", about: "allergen" });

  if (DIET_RULES.includes(m.diet)) {
    const d = dietAlert(m.diet as DietRule, p.ingredients);
    if (d.state === "present") reasons.push({ kind: "diet", diet: m.diet as DietRule, state: "present", evidence: d.evidence });
    else if (d.state === "may_contain") reasons.push({ kind: "diet_may_contain", diet: m.diet as DietRule, evidence: d.evidence });
    else if (d.state === "insufficient" && !allergenUnknown) reasons.push({ kind: "no_ingredients", about: "diet" });
  }

  if (p.sanity?.state === "suspicious") reasons.push({ kind: "label_inconsistent" });
  reasons.push(...childFlags(p, m));

  for (const id of opts.limits === false || p.estimated ? [] : TRACKED) {
    const ref = resolveReference(m, id);
    if (!ref || !isLimit(ref)) continue;
    const portion = p.amounts[id]?.value ?? null;
    if (portion === null) {
      reasons.push({ kind: "not_declared", nutrientId: id, ref });
      continue;
    }
    // "At least" what is logged today: a missing value is never counted as 0 in the other direction.
    const logged = today?.[id]?.knownPart ?? null;
    const total = new Decimal(logged ?? 0).plus(portion);
    if (total.gt(ref.value)) reasons.push({ kind: "over_limit", nutrientId: id, today: logged, portion, total: total.toString(), ref });
  }

  reasons.sort((a, b) => ORDER[a.kind] - ORDER[b.kind]);
  const state: FitState = reasons.some((r) => AVOID.includes(r.kind)) ? "avoid" : reasons.length ? "check" : "fits";
  return { memberId: m.id, name: m.name, state, reasons };
}

/** Every member, sharing one allergen pass. */
export function productFit(p: FitProduct, members: FitMember[], todayFor?: (memberId: string) => Record<TrackedNutrient, DayTotal>): MemberFit[] {
  const alerts = allergenAlerts(p);
  return members.map((m) => memberFit(p, m, todayFor?.(m.id), alerts));
}

/** F2: one line per nutrient the member HAS a reference for (none without one): today so far + this portion vs it. */
export interface LimitLine {
  nutrientId: TrackedNutrient;
  ref: ResolvedReference;
  /** Known part logged today, or null when nothing is logged. */
  today: string | null;
  /** This portion; null when the label does not give the nutrient (never 0). */
  portion: string | null;
  /** today + portion; null when the portion is unknown. */
  total: string | null;
  /** Only a limit can be gone over; a target or estimate never is. */
  over: boolean;
}

export function limitLines(m: Pick<Member, "ageBand" | "references">, amounts: Record<TrackedNutrient, LoggedAmount>, today?: Record<TrackedNutrient, DayTotal>): LimitLine[] {
  return TRACKED.flatMap((id) => {
    const ref = resolveReference(m, id);
    if (!ref) return [];
    const portion = amounts[id]?.value ?? null;
    const logged = today?.[id] && today[id].entries > 0 ? today[id].knownPart : null;
    const total = portion === null ? null : new Decimal(logged ?? 0).plus(portion).toString();
    return [{ nutrientId: id, ref, today: logged, portion, total, over: total !== null && isLimit(ref) && new Decimal(total).gt(ref.value) }];
  });
}
