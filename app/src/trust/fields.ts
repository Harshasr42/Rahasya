// Field-level verdicts across sources. Pure. Every source keeps its own value, unit and basis: nothing is merged,
// averaged or overwritten, zero stays zero, and there is no confidence score. Pairs are compared with the same
// per-nutrient tolerances as Smart Label Verification (src/nutrition/labelVerify.ts).
import { freshnessOf } from "@/nutrition/freshness";
import { compareNutrient, verifyLabel, type VerifyStatus } from "@/nutrition/labelVerify";
import { NUTRIENT_IDS, type NutrientId, type NutrientRecord } from "@/types/nutrition";
import type { FieldState, FieldValue, FieldVerdict, SourceRecord } from "./types";

const pick = (rs: NutrientRecord[], id: NutrientId) => rs.find((n) => n.nutrientId === id && n.declaredValue !== null) ?? rs.find((n) => n.nutrientId === id);
const unchecked = (r: NutrientRecord) => r.extractionState === "needs_review" || r.extractionState === "not_readable" || r.extractionState === "awaiting_confirmation";

function pairs<T>(xs: T[]): [T, T][] {
  return xs.flatMap((a, i) => xs.slice(i + 1).map((b): [T, T] => [a, b]));
}

function verdict(statuses: VerifyStatus[], present: number, opts: { unchecked: boolean; stale: boolean }, review: string): { state: FieldState; reason: string } {
  if (!present) return { state: "missing", reason: "no_source_has_it" };
  if (statuses.includes("USER_VERIFICATION_REQUIRED")) return { state: "conflicts", reason: "large_difference" };
  if (opts.unchecked) return { state: "needs_verification", reason: "not_checked_by_you" };
  if (statuses.includes("NEEDS_REVIEW")) return { state: "needs_verification", reason: review };
  if (opts.stale) return { state: "possibly_outdated", reason: "older_than_180_days" };
  return present === 1 ? { state: "single_source", reason: "only_one_source" } : { state: "agrees", reason: "sources_agree" };
}

export function compareFields(sources: SourceRecord[], now: Date): FieldVerdict[] {
  // Only a source that states when it was last changed can be called old; an unknown date claims neither way.
  const stale = new Set(sources.filter((s) => freshnessOf(s.lastModified, now).status === "stale").map((s) => s.key));
  const ids = NUTRIENT_IDS.filter((id) => sources.some((s) => s.nutrients.some((n) => n.nutrientId === id)));

  const nutrients = ids.map((id): FieldVerdict => {
    const rows = sources.map((s) => ({ s, r: pick(s.nutrients, id) }));
    const values = rows.map(({ s, r }): FieldValue => ({
      sourceKey: s.key,
      value: r?.declaredValue ?? null,
      unit: r?.declaredValue != null ? r.declaredUnit : null,
      basis: r?.declaredValue != null ? r.basis : null,
      review: r?.extractionState ?? null,
      ...(r?.originalExtracted ? { original: { value: r.originalExtracted.declaredValue, unit: r.originalExtracted.declaredUnit, basis: r.originalExtracted.basis } } : {}),
    }));
    const present = rows.filter((x) => x.r && x.r.declaredValue !== null);
    const results = pairs(present).map(([a, b]) => compareNutrient(id, a.r, b.r));
    const basisProblem = results.some((x) => x.reasons.includes("different_basis") || x.reasons.includes("per_g_vs_per_ml"));
    const v = verdict(results.map((x) => x.status), present.length, { unchecked: present.some((x) => unchecked(x.r!)), stale: present.some((x) => stale.has(x.s.key)) }, basisProblem ? "different_basis" : "small_difference");
    return { field: id, ...v, values };
  });

  const text = (field: "ingredients" | "allergens"): FieldVerdict => {
    // An empty allergen list is "not stated", never "allergen-free".
    const of = (s: SourceRecord) => (field === "ingredients" ? s.ingredients?.trim() || null : s.allergenTags.join(", ") || null);
    const side = (s: SourceRecord) => ({ product: { name: null, brand: null, variant: null, netQty: null, netUnit: null }, nutrients: [], ingredients: s.ingredients, allergenTags: s.allergenTags });
    const present = sources.filter((s) => of(s) !== null);
    const statuses = pairs(present).map(([a, b]) => verifyLabel(side(a), side(b)).find((f) => f.field === field)!.status);
    const v = verdict(statuses, present.length, { unchecked: false, stale: present.some((s) => stale.has(s.key)) }, "small_difference");
    return { field, ...v, values: sources.map((s) => ({ sourceKey: s.key, value: of(s), unit: null, basis: null, review: null })) };
  };

  return [...nutrients, text("ingredients"), text("allergens")];
}
