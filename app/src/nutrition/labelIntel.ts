// Label intelligence (FINAL-BUILD-PLAN Phase 3). Pure and deterministic; runs on the device.
// - Allergen and diet alerts in exactly four states. Never "safe", never "Jain-compliant".
// - Ingredient decoder: INS numbers and sugar names from the versioned files in src/data/refs. Function words only,
//   no harm claims.
// - Sugar in teaspoons: total sugars ÷ 4 g, always "≈" and "total sugar"; added sugar shown separately.
import Decimal from "decimal.js";
import { ALLERGEN_TERMS, DIET_TERMS, NOT_ALLERGEN_PHRASES, OFF_ALLERGEN_TAG, SULPHITE_INS } from "@/data/refs/dietTerms";
import { INS } from "@/data/refs/insCodex";
import { POLYOLS, SUGAR_ALIASES } from "@/data/refs/sugarAliases";

export type AlertState = "present" | "may_contain" | "not_found" | "insufficient";
export interface AlertResult {
  id: string;
  state: AlertState;
  /** The words (or source tags) that set the state; empty for not_found / insufficient. */
  evidence: string[];
}
export type DietRule = keyof typeof DIET_TERMS;

/** Lower case, words only, padded; "cocoa butter" → "cocoa" etc. so a non-allergen phrase never matches a group word. */
const norm = (s: string) => {
  let w = ` ${s.toLowerCase().replace(/[^a-z0-9']+/g, " ").trim()} `;
  for (const [phrase, keep] of Object.entries(NOT_ALLERGEN_PHRASES)) w = w.replaceAll(` ${phrase} `, ` ${keep} `);
  return w;
};
export const hits = (text: string, terms: readonly string[]) => terms.filter((t) => text.includes(` ${t} `));
const MAY = /(may contain|may also contain|contains? traces? of|traces? of|(?:manufactured|made|processed|packed) (?:in|on) (?:a )?(?:facility|premises|line|equipment)[^.]*)[^.]*/gi;

/** Splits label text into the main list and any "may contain …" statements (normalised words). */
export function labelParts(text: string | null | undefined): { main: string; may: string } | null {
  if (!text || !text.trim()) return null;
  const may: string[] = [];
  const main = text.replace(MAY, (m) => (may.push(m), " "));
  return { main: norm(main), may: norm(may.join(" ")) };
}
const parts = labelParts;
/** Mostly another script (Hindi, Kannada…): our word lists can't read it, so finding nothing proves nothing. */
export function unreadable(text: string | null | undefined): boolean {
  const letters = text?.match(/\p{L}/gu)?.length ?? 0;
  return letters - (text?.match(/\p{Script=Latin}/gu)?.length ?? 0) > letters / 2;
}
const insIn = (text: string) => [...text.matchAll(INS_RE)].map((m) => m[1].toLowerCase());

/**
 * One state per allergen group.
 * - present: the source's allergen tags, or a word in the ingredient list
 * - may_contain: the source's trace tags, or a word in a "may contain / traces of" statement
 * - not_found: there IS an ingredient list and nothing matched (this is not "safe")
 * - insufficient: no ingredient list (and no tag for this group)
 */
export function allergenAlerts(input: { ingredients?: string | null; allergenTags?: string[] | null; tracesTags?: string[] | null }): AlertResult[] {
  const p = parts(input.ingredients);
  const tagGroups = (tags?: string[] | null) => new Set((tags ?? []).map((t) => OFF_ALLERGEN_TAG[t]).filter(Boolean));
  const tagged = tagGroups(input.allergenTags);
  const traced = tagGroups(input.tracesTags);
  const blind = unreadable(input.ingredients);
  const ins = p ? insIn(input.ingredients ?? "") : [];
  return Object.entries(ALLERGEN_TERMS).map(([id, terms]) => {
    const present = p ? hits(p.main, terms) : [];
    if (id === "sulphite") present.push(...ins.filter((n) => SULPHITE_INS.includes(n)).map((n) => `INS ${n}`));
    if (tagged.has(id)) present.push("source allergen list");
    if (present.length) return { id, state: "present" as const, evidence: [...new Set(present)] };
    const may = p ? hits(p.may, terms) : [];
    if (traced.has(id)) may.push("source traces list");
    if (may.length) return { id, state: "may_contain" as const, evidence: [...new Set(may)] };
    return { id, state: p && !blind ? ("not_found" as const) : ("insufficient" as const), evidence: [] };
  });
}

/** The same four states for a diet: "present" means an ingredient that does not fit the diet is listed. */
export function dietAlert(rule: DietRule, ingredients: string | null | undefined): AlertResult {
  const p = parts(ingredients);
  if (!p) return { id: rule, state: "insufficient", evidence: [] };
  const present = hits(p.main, DIET_TERMS[rule]);
  if (present.length) return { id: rule, state: "present", evidence: present };
  const may = hits(p.may, DIET_TERMS[rule]);
  if (may.length) return { id: rule, state: "may_contain", evidence: may };
  if (unreadable(ingredients)) return { id: rule, state: "insufficient", evidence: [] };
  return { id: rule, state: "not_found", evidence: [] };
}

// ---------------------------------------------------------------- ingredient decoder
// "INS 322", "E322", "Emulsifier (322, 471)", "INS 500(ii)". Percentages are removed first.
const INS_RE = /(?:\bins\.?\s*(?:no\.?\s*)?|\be\s?|[(,]\s*)(\d{3,4}[a-e]?)(?:\s*\(\s*[ivx]+\s*\))?(?=\s*[),;]|\s|$)/gi;
const CLASSES = ["emulsifier", "stabiliser", "stabilizer", "thickener", "raising agent", "acidity regulator", "antioxidant", "preservative", "colour", "color", "flavour enhancer", "sweetener", "anticaking agent", "humectant", "flour treatment agent", "gelling agent"];

export interface DecodedLine {
  /** The ingredient as printed (trimmed). */
  text: string;
  ins: string | null;
  name: string | null;
  /** Plain function line, e.g. "emulsifier", "sugar". null when the reference files do not cover it. */
  fn: string | null;
  kind: "additive" | "sugar" | "polyol" | "class" | "other";
}
export interface Decoded {
  lines: DecodedLine[];
  /** Distinct sugar names found in the list ("sugar names in ingredients" count). */
  sugarNames: string[];
}

/** Top-level split on commas/semicolons, keeping bracketed sub-lists with their item. */
export function splitIngredients(text: string): string[] {
  const out: string[] = [];
  let depth = 0;
  let cur = "";
  for (const ch of text.replace(/^\s*ingredients?\s*:?\s*/i, "")) {
    if (ch === "(" || ch === "[") depth++;
    if (ch === ")" || ch === "]") depth = Math.max(0, depth - 1);
    if (depth === 0 && (ch === "," || ch === ";")) {
      out.push(cur);
      cur = "";
    } else cur += ch;
  }
  out.push(cur);
  return out.map((s) => s.replace(/\s+/g, " ").trim().replace(/\.$/, "")).filter(Boolean);
}

export function decodeIngredients(text: string | null | undefined): Decoded | null {
  if (!text || !text.trim()) return null;
  const lines: DecodedLine[] = [];
  const sugar = new Set<string>();
  for (const raw of splitIngredients(text.replace(MAY, " "))) {
    const clean = raw.replace(/\d+(\.\d+)?\s*%/g, "");
    const w = norm(clean);
    const codes = [...clean.matchAll(INS_RE)].map((m) => m[1].toLowerCase()).filter((c) => INS[c]);
    if (codes.length) {
      for (const c of codes) lines.push({ text: raw, ins: c, name: INS[c][0], fn: INS[c][1], kind: "additive" });
      continue;
    }
    const s = hits(w, SUGAR_ALIASES);
    // The longest matching sugar name ("liquid glucose" rather than "glucose") is the one we count.
    if (s.length) {
      const name = s.sort((a, b) => b.length - a.length)[0];
      sugar.add(name);
      lines.push({ text: raw, ins: null, name, fn: "sugar", kind: "sugar" });
      continue;
    }
    const pol = hits(w, POLYOLS);
    if (pol.length) {
      lines.push({ text: raw, ins: null, name: pol[0], fn: "sweetener (polyol)", kind: "polyol" });
      continue;
    }
    const cls = CLASSES.find((c) => w.startsWith(` ${c}`));
    lines.push({ text: raw, ins: null, name: null, fn: cls ? cls.replace("stabilizer", "stabiliser").replace(/^color$/, "colour") : null, kind: cls ? "class" : "other" });
  }
  return { lines, sugarNames: [...sugar] };
}

// ---------------------------------------------------------------- teaspoons
export const GRAMS_PER_TEASPOON = 4;
/** Grams of sugar → teaspoons, rounded to the nearest half. Returns null for a missing or invalid value. */
export function teaspoons(grams: string | null | undefined): string | null {
  if (grams == null || grams === "") return null;
  let g: Decimal;
  try {
    g = new Decimal(grams);
  } catch {
    return null;
  }
  if (g.isNeg() || !g.isFinite()) return null;
  if (g.isZero()) return "0";
  const halves = g.div(GRAMS_PER_TEASPOON).mul(2).toDecimalPlaces(0, Decimal.ROUND_HALF_UP);
  if (halves.isZero()) return "less than ½";
  return halves.div(2).toString();
}
