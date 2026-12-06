// Eligibility gates + recommendation class. The class ALWAYS comes from this deterministic code; no AI output can change
// it. Order matters: comparability, then data reliability, then the nutrient evidence.
import { COMPARE_CONFIG as C } from "./compareConfig";
import type { ComparabilityResult } from "./comparability";
import type { ValidationStatus } from "./fieldValidation";
import { meetsLevel } from "./fieldValidation";
import type { Evaluation } from "./multiNutrient";

export type RecommendationClass =
  | "VERIFIED_BETTER_NUTRITIONAL_OPTION"
  | "MIXED_NUTRITIONAL_TRADE_OFF"
  | "NO_CLEAR_NUTRITIONAL_ADVANTAGE"
  | "NOT_COMPARABLE"
  | "INSUFFICIENT_VERIFIED_DATA"
  | "NUTRITIONALLY_LESS_FAVOURABLE";

export interface AssessInput {
  comparability: ComparabilityResult;
  originalValidation: ValidationStatus;
  candidateValidation: ValidationStatus;
  /** Candidate has its own name, brand, variant and pack size. */
  candidateIdentityComplete: boolean;
  /** Both known and different (e.g. Indian original vs another country's record). */
  marketMismatch: boolean;
  /** Both profiles were built on the same portion and unit. */
  sameBasis: boolean;
  evaluation: Evaluation;
}

export interface Assessment {
  class: RecommendationClass;
  /** Eligible for a ranked "better option" only when VERIFIED_BETTER. */
  eligible: boolean;
  /** Short machine codes for failed gates / reasons; the UI maps them to plain words. */
  reasons: string[];
  comparability: ComparabilityResult;
  originalValidation: ValidationStatus;
  candidateValidation: ValidationStatus;
  evaluation: Evaluation;
}

export function assess(i: AssessInput): Assessment {
  const done = (cls: RecommendationClass, reasons: string[]): Assessment => ({
    class: cls,
    eligible: cls === "VERIFIED_BETTER_NUTRITIONAL_OPTION",
    reasons,
    comparability: i.comparability,
    originalValidation: i.originalValidation,
    candidateValidation: i.candidateValidation,
    evaluation: i.evaluation,
  });
  const c = i.comparability.status;
  if (c === "NOT_COMPARABLE") return done("NOT_COMPARABLE", i.comparability.differences);
  if (c === "INSUFFICIENT_CLASSIFICATION_DATA") return done("INSUFFICIENT_VERIFIED_DATA", ["classification_missing"]);

  const gates: string[] = [];
  if (!i.candidateIdentityComplete) gates.push("identity_incomplete");
  if (i.marketMismatch) gates.push("market_mismatch");
  if (!i.sameBasis) gates.push("basis_mismatch");
  if (!meetsLevel(i.candidateValidation, "recommend")) gates.push(`candidate_${i.candidateValidation.toLowerCase()}`);
  if (!meetsLevel(i.originalValidation, "recommend")) gates.push(`original_${i.originalValidation.toLowerCase()}`);
  const known = (r: { nutrientId: string; original: unknown }) => r.original != null;
  // A key limit nutrient known on the original but missing on the candidate: a hidden trade-off cannot be excluded.
  const hidden = i.evaluation.unknown.filter((r) => C.mustKnowIfOriginalKnown.includes(r.nutrientId) && known(r));
  if (hidden.length) gates.push(...hidden.map((r) => `missing_${r.nutrientId}`));
  if (gates.length) return done("INSUFFICIENT_VERIFIED_DATA", gates);

  const e = i.evaluation;
  const limitWorse = e.worsened.some((r) => r.limit);
  const significantWorse = e.worsened.some((r) => r.significant);
  if (!e.improved.length && !e.worsened.length) return done("NO_CLEAR_NUTRITIONAL_ADVANTAGE", ["similar_everywhere"]);
  if (!e.improved.length) return done("NUTRITIONALLY_LESS_FAVOURABLE", []);
  if (limitWorse || significantWorse) return done("MIXED_NUTRITIONAL_TRADE_OFF", e.worsened.map((r) => `worse_${r.nutrientId}`));
  if (c === "CONDITIONALLY_COMPARABLE") return done("NO_CLEAR_NUTRITIONAL_ADVANTAGE", ["conditionally_comparable", ...i.comparability.differences]);
  if (e.score <= 0) return done("NO_CLEAR_NUTRITIONAL_ADVANTAGE", ["score_not_positive"]);
  return done("VERIFIED_BETTER_NUTRITIONAL_OPTION", []);
}

/** Rank only eligible assessments (score, then fewer unknowns). Everything else is grouped, never ranked. */
export function rankEligible<T extends { assessment: Assessment }>(items: T[]): { ranked: T[]; others: Record<Exclude<RecommendationClass, "VERIFIED_BETTER_NUTRITIONAL_OPTION">, T[]> } {
  const ranked = items
    .filter((x) => x.assessment.eligible)
    .sort((a, b) => b.assessment.evaluation.score - a.assessment.evaluation.score || a.assessment.evaluation.unknown.length - b.assessment.evaluation.unknown.length);
  const others = { MIXED_NUTRITIONAL_TRADE_OFF: [], NO_CLEAR_NUTRITIONAL_ADVANTAGE: [], NOT_COMPARABLE: [], INSUFFICIENT_VERIFIED_DATA: [], NUTRITIONALLY_LESS_FAVOURABLE: [] } as unknown as ReturnType<typeof rankEligible<T>>["others"];
  for (const x of items) if (!x.assessment.eligible) others[x.assessment.class as keyof typeof others].push(x);
  return { ranked, others };
}
