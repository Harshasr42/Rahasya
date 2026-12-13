// Claim check (T3). Pure and deterministic. A claim printed on the pack is compared with the same pack's own nutrition
// table and ingredient list, using only the FSSAI conditions in src/data/refs/claimRules.ts. Three states:
// - consistent: the label's own numbers meet the condition (nothing in the label information contradicts it)
// - does_not_match_label: the label's own numbers or ingredients break the condition (printed values kept)
// - cannot_check: no verified rule for this claim, the value is not declared, or the label cannot decide it
// Never "true"/"false" or "misleading": we only compare the label with itself.
import Decimal from "decimal.js";
import { CLAIM_RULE_SOURCES, CLAIM_RULES, NO_ADDED_SALT_TERMS, NO_ADDED_SUGAR_EXTRA_TERMS, type ClaimRule, type Limit } from "@/data/refs/claimRules";
import { INS } from "@/data/refs/insCodex";
import { SUGAR_ALIASES } from "@/data/refs/sugarAliases";
import type { NutrientRecord } from "@/types/nutrition";
import { hits, labelParts } from "./labelIntel";
import { valueOf } from "./sanity";

export type ClaimId = keyof typeof CLAIM_RULES | "no_added_sugar" | "no_added_salt";
export type ClaimState = "consistent" | "does_not_match_label" | "cannot_check";
export type CannotReason = "unknown_claim" | "comparative" | "no_basis" | "not_declared" | "no_condition" | "no_energy" | "maybe_oil" | "no_ingredients";

export interface ClaimResult {
  /** The claim as printed. */
  claim: string;
  id: ClaimId | null;
  state: ClaimState;
  /** Why it cannot be checked (cannot_check only). */
  reason?: CannotReason;
  /** The citation line (rule id) used. */
  cite?: string;
  /** Printed values behind a mismatch: nutrient, value, limit, base ("100 g"/"100 ml"), or the ingredient words. */
  detail?: Record<string, string>;
}

const words = (s: string) => ` ${s.toLowerCase().replace(/[^a-z0-9.]+/g, " ").trim()} `;
const has = (w: string, ...xs: string[]) => xs.some((x) => w.includes(` ${x} `));

/** Printed claim → rule id (Schedule II synonyms: free = zero/no/without/negligible; low = little/lite/light; high = rich). */
export function claimId(text: string): ClaimId | "comparative" | null {
  const w = words(text).replace(/ 0 ?g /g, " zero ").replace(/ trans fats? /g, " transfat ").replace(/ saturated fats? | sat fats? /g, " satfat ").replace(/ fiber /g, " fibre ");
  if (/ (no|without) added sugars? | no sugars? added /.test(w)) return "no_added_sugar";
  if (/ (no|without) added salt | no salt added /.test(w)) return "no_added_salt";
  if (has(w, "reduced", "lower", "less", "lesser", "fewer", "more", "increased", "extra")) return "comparative";
  const free = has(w, "free", "zero", "no", "without", "negligible", "nil");
  const veryLow = / very low /.test(w);
  const low = has(w, "low", "little", "lite", "light") || /contains a small amount of|low source of/.test(w);
  const high = has(w, "high", "rich");
  const source = has(w, "source", "provides", "contains");
  if (has(w, "transfat")) return free ? "trans_fat_free" : null;
  if (has(w, "satfat")) return free ? "saturated_fat_free" : low ? "saturated_fat_low" : null;
  if (has(w, "cholesterol")) return free ? "cholesterol_free" : low ? "cholesterol_low" : null;
  if (has(w, "fat", "fats")) return free ? "fat_free" : low ? "fat_low" : null;
  if (has(w, "sugar", "sugars")) return free ? "sugars_free" : low ? "sugars_low" : null;
  if (has(w, "sodium")) return free ? "sodium_free" : veryLow ? "sodium_very_low" : low ? "sodium_low" : null;
  if (has(w, "calorie", "calories", "kcal", "energy")) return free ? "energy_free" : low || has(w, "few") ? "energy_low" : null;
  if (has(w, "fibre")) return high ? "fibre_high" : source ? "fibre_source" : null;
  return null;
}

type Per100 = { form: "solid" | "liquid"; base: string; get: (id: Limit["nutrient"]) => Decimal | null };

/** Values per 100 g / 100 ml: the label's own column, or its per-serving column × 100 ÷ serving. */
function per100(rows: NutrientRecord[]): Per100 | null {
  const declared = rows.filter((r) => r.declaredValue !== null && r.declaredUnit);
  for (const [basis, form, base] of [["per_100g", "solid", "100 g"], ["per_100ml", "liquid", "100 ml"]] as const) {
    if (declared.some((r) => r.basis === basis)) {
      return { form, base, get: (id) => { const r = declared.find((x) => x.basis === basis && x.nutrientId === id); return r ? valueOf(r) : null; } };
    }
  }
  const ps = declared.find((r) => r.basis === "per_serving" && r.servingUnit && r.servingQty && Number(r.servingQty) > 0);
  if (!ps) return null;
  const unit = ps.servingUnit!;
  const qty = new Decimal(ps.servingQty!);
  return {
    form: unit === "g" ? "solid" : "liquid",
    base: unit === "g" ? "100 g" : "100 ml",
    get: (id) => {
      const r = declared.find((x) => x.basis === "per_serving" && x.nutrientId === id && x.servingUnit === unit && x.servingQty === ps.servingQty);
      const v = r ? valueOf(r) : null;
      return v ? v.mul(100).div(qty) : null;
    },
  };
}

const show = (d: Decimal) => d.toDecimalPlaces(3).toString();
const meets = (v: Decimal, op: Limit["op"], lim: string) => (op === "lte" ? v.lte(lim) : op === "lt" ? v.lt(lim) : v.gte(lim));
const unitOf = (n: Limit["nutrient"]) => (n === "energy" ? "kcal" : "g");

function checkRule(claim: string, id: keyof typeof CLAIM_RULES, rows: NutrientRecord[]): ClaimResult {
  const rule: ClaimRule = CLAIM_RULES[id];
  const base = { claim, id, cite: rule.cite };
  const p = per100(rows);
  if (!p) return { ...base, state: "cannot_check", reason: "no_basis" };
  let unsure: CannotReason | null = null;
  for (const l of rule.all) {
    const lim = p.form === "solid" ? l.solid : l.liquid;
    if (lim === null) {
      unsure ??= "no_condition";
      continue;
    }
    const v = p.get(l.nutrient);
    if (!v) {
      unsure ??= "not_declared";
      continue;
    }
    if (meets(v, l.op, lim)) continue;
    // Fibre: the per-100 kcal route can still meet the condition.
    if (l.per100kcal) {
      const e = p.get("energy");
      if (!e || e.lte(0)) {
        unsure ??= "no_energy";
        continue;
      }
      if (v.mul(100).div(e).gte(l.per100kcal)) continue;
    }
    if (rule.oilLimit && v.lt(rule.oilLimit)) {
      unsure ??= "maybe_oil";
      continue;
    }
    return { ...base, state: "does_not_match_label", detail: { nutrient: l.nutrient, value: `${show(v)} ${unitOf(l.nutrient)}`, limit: `${lim} ${unitOf(l.nutrient)}`, base: p.base, op: l.op } };
  }
  if (rule.satEnergyMax10) {
    const sat = p.get("saturated_fat");
    const e = p.get("energy");
    if (!sat) unsure ??= "not_declared";
    else if (!e || e.lte(0)) unsure ??= "no_energy";
    else {
      const pct = sat.mul(9).div(e).mul(100); // fat 9 kcal/g, FSS (Labelling and Display) Regulations 2020, 5(3)(e)(i)
      if (pct.gt(10)) return { ...base, state: "does_not_match_label", detail: { nutrient: "saturated_fat_energy", value: `${pct.toDecimalPlaces(1).toString()} %`, limit: "10 %", base: p.base, op: "lte" } };
    }
  }
  return unsure ? { ...base, state: "cannot_check", reason: unsure } : { ...base, state: "consistent" };
}

/** Sugar names for regulation 6(1); maltodextrin is a starch product, not a sugar, so it is not counted here. */
const SUGAR_TERMS = [...SUGAR_ALIASES.filter((s) => s !== "maltodextrin"), ...NO_ADDED_SUGAR_EXTRA_TERMS];
const SODIUM_INS = Object.entries(INS).filter(([, [name]]) => /sodium/i.test(name)).map(([code]) => code);
const INS_CODE = /(?:\bins\.?\s*(?:no\.?\s*)?|\be\s?|[(,]\s*)(\d{3,4}[a-e]?)\b/gi;

function checkNoAdded(claim: string, id: "no_added_sugar" | "no_added_salt", ingredients: string | null | undefined, rows: NutrientRecord[]): ClaimResult {
  const cite = id === "no_added_sugar" ? "reg6_1" : "reg6_2";
  const base = { claim, id, cite };
  const p = labelParts(ingredients);
  if (!p) return { ...base, state: "cannot_check", reason: "no_ingredients" };
  const found = hits(p.main, id === "no_added_sugar" ? SUGAR_TERMS : NO_ADDED_SALT_TERMS);
  if (id === "no_added_salt") {
    const main = (ingredients ?? "").replace(/(may contain|traces? of)[^.]*/gi, " ");
    for (const m of main.matchAll(INS_CODE)) if (SODIUM_INS.includes(m[1].toLowerCase())) found.push(`INS ${m[1]}`);
  } else {
    const added = rows.find((r) => r.nutrientId === "added_sugars" && r.declaredValue !== null && r.declaredUnit);
    const v = added && valueOf(added);
    if (v && v.gt(0)) found.push(`${added!.printedName || "added sugars"} ${added!.declaredValue} ${added!.declaredUnit}`);
  }
  return found.length ? { ...base, state: "does_not_match_label", detail: { words: [...new Set(found)].join(", ") } } : { ...base, state: "consistent" };
}

/** The full citation line for a result's rule id. */
export function claimCitation(cite: string | undefined): string | null {
  if (!cite) return null;
  return cite in CLAIM_RULE_SOURCES ? CLAIM_RULE_SOURCES[cite as keyof typeof CLAIM_RULE_SOURCES] : `${CLAIM_RULE_SOURCES.schedule1.replace(/, Schedule I$/, "")}, ${cite}`;
}

/** Every printed claim, each with one state. */
export function checkClaims(claims: readonly string[] | null | undefined, nutrients: NutrientRecord[], ingredients?: string | null): ClaimResult[] {
  return (claims ?? []).filter((c) => c.trim()).map((claim) => {
    const id = claimId(claim);
    if (id === null) return { claim, id: null, state: "cannot_check", reason: "unknown_claim" };
    if (id === "comparative") return { claim, id: null, state: "cannot_check", reason: "comparative" };
    if (id === "no_added_sugar" || id === "no_added_salt") return checkNoAdded(claim, id, ingredients, nutrients);
    return checkRule(claim, id, nutrients);
  });
}
