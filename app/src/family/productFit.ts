// "Who is this for?" (F1). Pure and deterministic; runs on the device, so family data never leaves it.
// One state per member from the label information only:
// - avoid: one of the member's allergen groups is present / may be present, or an ingredient does not fit their diet
// - check: the label cannot answer (no ingredient list), the label contradicts itself, a nutrient the member has a
//   limit for is not declared, or today so far + this portion goes over that member's own limit
// - fits: nothing found in the label information (never "safe")
// Limits come only from resolveReference (the member's own number or a cited WHO value); no threshold is invented.
import Decimal from "decimal.js";
import { allergenAlerts, dietAlert, type AlertResult, type DietRule } from "@/nutrition/labelIntel";
import type { SanityResult } from "@/nutrition/sanity";
import { resolveReference, type ResolvedReference } from "@/nutrition/references";
import { TRACKED, type Allergen, type LoggedAmount, type Member, type TrackedNutrient } from "./model";
import type { DayTotal } from "./totals";

export type FitState = "avoid" | "check" | "fits";
export type FitReason =
  | { kind: "allergen"; group: Allergen; state: "present" | "may_contain"; evidence: string[] }
  | { kind: "diet"; diet: DietRule; state: "present"; evidence: string[] }
  | { kind: "diet_may_contain"; diet: DietRule; evidence: string[] }
  | { kind: "label_inconsistent" }
  | { kind: "over_limit"; nutrientId: TrackedNutrient; today: string | null; portion: string; total: string; ref: ResolvedReference }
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
  /** This portion's amounts (amountsFor). */
  amounts: Record<TrackedNutrient, LoggedAmount>;
}

const DIET_RULES: readonly string[] = ["veg", "egg", "jain", "vegan"];
const isLimit = (r: ResolvedReference) => r.type === "upper_limit" || r.type === "personal_limit";
const ORDER: Record<FitReason["kind"], number> = { allergen: 0, diet: 1, label_inconsistent: 2, over_limit: 3, diet_may_contain: 4, no_ingredients: 5, not_declared: 6 };
const AVOID: readonly FitReason["kind"][] = ["allergen", "diet"];

/** One member. `today` is that member's day totals (dayTotals); omit it to judge this portion alone. */
export function memberFit(p: FitProduct, m: Pick<Member, "id" | "name" | "ageBand" | "diet" | "allergens" | "references">, today?: Record<TrackedNutrient, DayTotal>, alerts: AlertResult[] = allergenAlerts(p)): MemberFit {
  const reasons: FitReason[] = [];

  let allergenUnknown = false;
  for (const g of m.allergens) {
    const a = alerts.find((x) => x.id === g);
    if (!a) continue;
    if (a.state === "present" || a.state === "may_contain") reasons.push({ kind: "allergen", group: g, state: a.state, evidence: a.evidence });
    else if (a.state === "insufficient") allergenUnknown = true;
  }
  if (allergenUnknown) reasons.push({ kind: "no_ingredients", about: "allergen" });

  if (DIET_RULES.includes(m.diet)) {
    const d = dietAlert(m.diet as DietRule, p.ingredients);
    if (d.state === "present") reasons.push({ kind: "diet", diet: m.diet as DietRule, state: "present", evidence: d.evidence });
    else if (d.state === "may_contain") reasons.push({ kind: "diet_may_contain", diet: m.diet as DietRule, evidence: d.evidence });
    else if (d.state === "insufficient" && !allergenUnknown) reasons.push({ kind: "no_ingredients", about: "diet" });
  }

  if (p.sanity?.state === "suspicious") reasons.push({ kind: "label_inconsistent" });

  for (const id of TRACKED) {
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
export function productFit(p: FitProduct, members: Pick<Member, "id" | "name" | "ageBand" | "diet" | "allergens" | "references">[], todayFor?: (memberId: string) => Record<TrackedNutrient, DayTotal>): MemberFit[] {
  const alerts = allergenAlerts(p);
  return members.map((m) => memberFit(p, m, todayFor?.(m.id), alerts));
}
