// Data-sanity checks (SANITY_V2). Pure and deterministic. A record is FLAGGED, never rejected or changed: the original
// values are kept, the reason is shown ("Looks inconsistent — check the packet"), and a suspicious record is never
// ranked as an alternative. Everything here is approximate by design: it catches records that cannot be right, not
// records that are merely rounded. V2 adds checks of the label against itself (columns, units, statements, veg mark).
import Decimal from "decimal.js";
import type { Basis, NutrientId, NutrientRecord } from "@/types/nutrition";
import { ALLERGEN_TERMS } from "@/data/refs/dietTerms";
import { dietAlert, hits, labelParts } from "./labelIntel";

export const SANITY_VERSION = "SANITY_V2";

/** Text read from the packet besides the table (T1). Every field is optional; a missing one skips its check. */
export interface LabelText {
  allergenStatement?: string | null;
  vegMark?: "green" | "brown" | "none" | "unreadable" | null;
}

export type SanityState = "consistent" | "suspicious" | "insufficient_data";
export type SanityCode =
  | "sugars_exceed_carbohydrate"
  | "saturated_exceeds_fat"
  | "trans_exceeds_fat"
  | "added_exceeds_total_sugars"
  | "impossible_amount"
  | "energy_mismatch"
  | "zero_sugar_but_sugar_ingredient"
  | "columns_disagree"
  | "energy_units_disagree"
  | "salt_sodium_disagree"
  | "net_vs_serving_impossible"
  | "allergen_statement_not_in_ingredients"
  | "allergen_in_ingredients_not_in_statement"
  | "veg_mark_conflict";

export interface SanityFinding {
  code: SanityCode;
  nutrients: NutrientId[];
  /** Plain values used by the message (as printed, never recomputed by AI). */
  detail: Record<string, string>;
}
export interface SanityResult {
  version: typeof SANITY_VERSION;
  state: SanityState;
  basis: Basis | null;
  findings: SanityFinding[];
}

/** Label rounding: macros are commonly printed to the nearest gram, so a 0.5 g margin is never treated as an error. */
const ROUND_G = new Decimal("0.5");
/** Energy: Atwater factors are approximations; allow ±20 % plus 20 kcal before calling a record inconsistent. */
const ENERGY_REL = new Decimal("0.2");
const ENERGY_ABS = new Decimal("20");
/** Physical limits per 100 g / 100 ml. Pure fat is ~900 kcal/100 g; table salt is ~39.3 g sodium/100 g. */
const MAX_ENERGY_KCAL = new Decimal("900");
const MAX_SODIUM_G = new Decimal("40");
const MAX_MACRO_G = new Decimal("100");

/** Sugar names that, as the FIRST ingredient, mean the product is mostly sugar. (Moves to src/data/refs in Phase B.) */
export const SUGAR_NAMES = [
  "sugar",
  "sucrose",
  "dextrose",
  "glucose",
  "fructose",
  "maltose",
  "invert sugar",
  "liquid glucose",
  "glucose syrup",
  "corn syrup",
  "jaggery",
  "gur",
  "khandsari",
  "honey",
] as const;
const POLYOL_NAMES = ["maltitol", "sorbitol", "xylitol", "erythritol", "isomalt", "lactitol", "mannitol", "polyol"];

const words = (s: string) => ` ${s.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim()} `;

/** The first ingredient, with any bracketed sub-list or percentage removed. */
export function firstIngredient(text: string | null | undefined): string | null {
  if (!text?.trim()) return null;
  let depth = 0;
  let out = "";
  for (const ch of text.replace(/^\s*ingredients?\s*:?\s*/i, "")) {
    if (ch === "(" || ch === "[") depth++;
    else if (ch === ")" || ch === "]") depth = Math.max(0, depth - 1);
    else if (depth === 0 && (ch === "," || ch === ";" || ch === ".")) break;
    else if (depth === 0) out += ch;
  }
  const s = out.replace(/\d+(\.\d+)?\s*%/g, "").trim();
  return s || null;
}

export function isSugarName(ingredient: string): boolean {
  const w = words(ingredient);
  return SUGAR_NAMES.some((n) => w.includes(` ${n} `));
}
const mentionsPolyol = (text: string | null | undefined) => !!text && POLYOL_NAMES.some((p) => words(text).includes(` ${p} `));

const dec = (x: string | null | undefined): Decimal | null => {
  if (x == null || x === "") return null;
  try {
    const d = new Decimal(x);
    return d.isFinite() ? d : null;
  } catch {
    return null;
  }
};

/** Grams (or kcal for energy) of one nutrient on the chosen basis; null when not declared or not convertible. */
function amount(rows: NutrientRecord[], id: NutrientId, basis: Basis): Decimal | null {
  const r = rows.find((n) => n.nutrientId === id && n.basis === basis && n.declaredValue !== null && n.declaredUnit);
  return r ? valueOf(r) : null;
}
/** One record's value in g (kcal for energy); null when not convertible. */
export function valueOf(r: NutrientRecord): Decimal | null {
  const v = dec(r.declaredValue);
  if (!v) return null;
  switch (r.declaredUnit) {
    case "g":
      return v;
    case "mg":
      return v.div(1000);
    case "mcg":
      return v.div(1_000_000);
    case "kcal":
      return v;
    case "kJ":
      return v.div("4.184");
    default:
      return null;
  }
}

/** The basis with the most declared values (per 100 g / 100 ml preferred on a tie). */
function pickBasis(rows: NutrientRecord[]): Basis | null {
  const order: Basis[] = ["per_100g", "per_100ml", "per_serving", "per_pack"];
  let best: Basis | null = null;
  let n = 0;
  for (const b of order) {
    const c = rows.filter((r) => r.basis === b && r.declaredValue !== null).length;
    if (c > n) {
      best = b;
      n = c;
    }
  }
  return best;
}

const s = (d: Decimal) => d.toDecimalPlaces(1).toString();
const printed = (r: NutrientRecord) => `${r.declaredValue} ${r.declaredUnit}`;
const declared = (r: NutrientRecord) => r.declaredValue !== null && !!r.declaredUnit;

// ---------------------------------------------------------------- V2: the label against itself
/** Half the smallest printed step, in g / kcal: what rounding alone can explain. */
const STEP: Record<string, Decimal> = { g: new Decimal("0.5"), mg: new Decimal("0.005"), mcg: new Decimal("0.000005"), kcal: new Decimal("1"), kJ: new Decimal("1") };
/** Beyond rounding, columns may differ by this share before we call them inconsistent. */
const COLUMN_REL = new Decimal("0.1");
/** kJ = 4.184 × kcal; labels round each, so allow 5 % or 10 kJ. */
const KJ_PER_KCAL = new Decimal("4.184");
/** Salt ≈ 2.5 × sodium (the factor labels use); allow 10 % or 0.05 g for rounding. */
const SALT_PER_SODIUM = new Decimal("2.5");
/** Allergen groups the reverse check (in ingredients, missing from the statement) covers; others vary by threshold. */
const STATEMENT_GROUPS = ["milk", "egg", "peanut", "tree_nut", "wheat_gluten", "soy", "fish", "crustacean"];

/** Per-serving column ≠ per-100 column × serving ÷ 100 (beyond rounding). The first mismatch's printed values are kept. */
function columnsCheck(rows: NutrientRecord[]): SanityFinding | null {
  const bad: NutrientId[] = [];
  let detail: Record<string, string> = {};
  for (const ps of rows.filter((r) => r.basis === "per_serving" && declared(r))) {
    const qty = dec(ps.servingQty);
    if (!qty || qty.lte(0) || !ps.servingUnit) continue;
    const base = ps.servingUnit === "g" ? "per_100g" : "per_100ml";
    const p = rows.find((r) => r.nutrientId === ps.nutrientId && r.basis === base && declared(r));
    const a = p && valueOf(p);
    const b = valueOf(ps);
    if (!p || !a || !b) continue;
    const expected = a.mul(qty).div(100);
    const tol = Decimal.max(STEP[ps.declaredUnit!].plus(STEP[p.declaredUnit!].mul(qty).div(100)), expected.mul(COLUMN_REL));
    if (b.minus(expected).abs().gt(tol)) {
      if (!bad.length) detail = { name: ps.printedName || ps.nutrientId, per100: printed(p), base: base === "per_100g" ? "100 g" : "100 ml", serving: `${ps.servingQty} ${ps.servingUnit}`, perServing: printed(ps) };
      bad.push(ps.nutrientId);
    }
  }
  return bad.length ? { code: "columns_disagree", nutrients: bad, detail } : null;
}

/** Both kJ and kcal printed on one basis and they do not agree. */
function energyUnitsCheck(rows: NutrientRecord[]): SanityFinding | null {
  for (const b of ["per_100g", "per_100ml", "per_serving", "per_pack"] as Basis[]) {
    const e = rows.filter((r) => r.nutrientId === "energy" && r.basis === b && declared(r));
    const kj = e.find((r) => r.declaredUnit === "kJ");
    const kcal = e.find((r) => r.declaredUnit === "kcal");
    const j = dec(kj?.declaredValue);
    const c = dec(kcal?.declaredValue);
    if (j && c && j.minus(c.mul(KJ_PER_KCAL)).abs().gt(Decimal.max(j.mul("0.05"), 10)))
      return { code: "energy_units_disagree", nutrients: ["energy"], detail: { kj: printed(kj!), kcal: printed(kcal!) } };
  }
  return null;
}

/** Salt and sodium both printed on the chosen basis and salt is not ≈ 2.5 × sodium. */
function saltSodiumCheck(rows: NutrientRecord[], basis: Basis): SanityFinding | null {
  const salt = rows.find((r) => r.nutrientId === "salt" && r.basis === basis && declared(r));
  const sodium = rows.find((r) => r.nutrientId === "sodium" && r.basis === basis && declared(r));
  const a = salt && valueOf(salt);
  const b = sodium && valueOf(sodium);
  if (!a || !b) return null;
  return a.minus(b.mul(SALT_PER_SODIUM)).abs().gt(Decimal.max(a.mul("0.1"), "0.05"))
    ? { code: "salt_sodium_disagree", nutrients: ["salt", "sodium"], detail: { salt: printed(salt!), sodium: printed(sodium!) } }
    : null;
}

/** A serving larger than the whole pack (same unit). */
function netServingCheck(rows: NutrientRecord[]): SanityFinding | null {
  const r = rows.find((x) => x.servingUnit && x.servingUnit === x.netUnit && dec(x.servingQty) && dec(x.netQty));
  if (!r || !dec(r.servingQty)!.gt(dec(r.netQty)!)) return null;
  return { code: "net_vs_serving_impossible", nutrients: [], detail: { serving: `${r.servingQty} ${r.servingUnit}`, net: `${r.netQty} ${r.netUnit}` } };
}

/** The "Contains: …" line and the ingredient list should name the same allergen groups. Shown as "check the packet". */
function statementChecks(statement: string | null | undefined, ingredients: string | null | undefined): SanityFinding[] {
  const st = labelParts(statement);
  const ing = labelParts(ingredients);
  if (!st || !ing) return [];
  const out: SanityFinding[] = [];
  const quote = statement!.trim().slice(0, 160);
  const notListed: string[] = [];
  const notStated: string[] = [];
  for (const [id, terms] of Object.entries(ALLERGEN_TERMS)) {
    const said = hits(st.main, terms);
    const inList = hits(ing.main, terms);
    if (said.length && !inList.length) notListed.push(...said);
    if (inList.length && !hits(st.main + st.may, terms).length && STATEMENT_GROUPS.includes(id)) notStated.push(...inList);
  }
  if (notListed.length) out.push({ code: "allergen_statement_not_in_ingredients", nutrients: [], detail: { statement: quote, words: notListed.join(", ") } });
  if (notStated.length) out.push({ code: "allergen_in_ingredients_not_in_statement", nutrients: [], detail: { statement: quote, words: notStated.join(", ") } });
  return out;
}

/** Green (vegetarian) mark, but the ingredient list names egg, meat, fish or gelatin. */
function vegMarkCheck(mark: LabelText["vegMark"], ingredients: string | null | undefined): SanityFinding | null {
  if (mark !== "green") return null;
  const a = dietAlert("veg", ingredients);
  return a.state === "present" ? { code: "veg_mark_conflict", nutrients: [], detail: { words: a.evidence.join(", ") } } : null;
}

export function checkSanity(nutrients: NutrientRecord[], ingredientsText?: string | null, label: LabelText = {}): SanityResult {
  const labelFindings = [
    columnsCheck(nutrients),
    energyUnitsCheck(nutrients),
    netServingCheck(nutrients),
    ...statementChecks(label.allergenStatement, ingredientsText),
    vegMarkCheck(label.vegMark, ingredientsText),
  ].filter((f): f is SanityFinding => f !== null);
  const basis = pickBasis(nutrients);
  const findings: SanityFinding[] = [];
  if (!basis) return { version: SANITY_VERSION, state: labelFindings.length ? "suspicious" : "insufficient_data", basis: null, findings: labelFindings };
  const get = (id: NutrientId) => amount(nutrients, id, basis);
  const energy = get("energy");
  const protein = get("protein");
  const carbs = get("carbohydrate");
  const sugars = get("total_sugars");
  const added = get("added_sugars");
  const fat = get("total_fat");
  const sat = get("saturated_fat");
  const trans = get("trans_fat");
  const sodium = get("sodium");
  const fibre = get("fibre");

  // Hard checks: a part can never exceed its whole (beyond label rounding).
  if (sugars && carbs && sugars.gt(carbs.plus(ROUND_G)))
    findings.push({ code: "sugars_exceed_carbohydrate", nutrients: ["total_sugars", "carbohydrate"], detail: { sugars: s(sugars), carbs: s(carbs) } });
  if (sat && fat && sat.gt(fat.plus(ROUND_G)))
    findings.push({ code: "saturated_exceeds_fat", nutrients: ["saturated_fat", "total_fat"], detail: { sat: s(sat), fat: s(fat) } });
  if (trans && fat && trans.gt(fat.plus(ROUND_G)))
    findings.push({ code: "trans_exceeds_fat", nutrients: ["trans_fat", "total_fat"], detail: { trans: s(trans), fat: s(fat) } });
  if (added && sugars && added.gt(sugars.plus(ROUND_G)))
    findings.push({ code: "added_exceeds_total_sugars", nutrients: ["added_sugars", "total_sugars"], detail: { added: s(added), sugars: s(sugars) } });

  // Physical limits only make sense per 100 g / 100 ml.
  if (basis === "per_100g" || basis === "per_100ml") {
    const over: NutrientId[] = [];
    for (const [id, v] of [
      ["protein", protein],
      ["carbohydrate", carbs],
      ["total_fat", fat],
      ["total_sugars", sugars],
      ["fibre", fibre],
    ] as const)
      if (v && v.gt(MAX_MACRO_G.plus(ROUND_G))) over.push(id);
    if (sodium && sodium.gt(MAX_SODIUM_G)) over.push("sodium");
    if (energy && energy.gt(MAX_ENERGY_KCAL.mul("1.05"))) over.push("energy");
    if (protein && carbs && fat && protein.plus(carbs).plus(fat).gt(MAX_MACRO_G.mul("1.05"))) over.push("total_fat");
    if (over.length) findings.push({ code: "impossible_amount", nutrients: [...new Set(over)], detail: {} });
  }

  // Approximate energy check (Atwater 4/4/9). Fibre may be inside carbohydrate at ~2 kcal/g, and polyols at 0–2.4,
  // so the lower bound drops accordingly; the upper bound counts every gram of carbohydrate at 4 kcal.
  let energyChecked = false;
  if (energy && protein && carbs && fat) {
    energyChecked = true;
    const high = protein.mul(4).plus(carbs.mul(4)).plus(fat.mul(9));
    let low = high;
    if (fibre) low = low.minus(Decimal.min(fibre, carbs).mul(2));
    if (mentionsPolyol(ingredientsText)) low = protein.mul(4).plus(fat.mul(9));
    const lo = low.mul(Decimal.sub(1, ENERGY_REL)).minus(ENERGY_ABS);
    const hi = high.mul(Decimal.add(1, ENERGY_REL)).plus(ENERGY_ABS);
    if (energy.lt(lo) || energy.gt(hi))
      findings.push({ code: "energy_mismatch", nutrients: ["energy"], detail: { declared: energy.toDecimalPlaces(0).toString(), estimate: high.toDecimalPlaces(0).toString() } });
  }

  // Sugar declared as 0 while a sugar is the first (largest) ingredient: e.g. a glucose drink listed with 0 g sugars.
  const first = firstIngredient(ingredientsText);
  if (sugars && sugars.lt(ROUND_G) && carbs && carbs.gte(20) && first && isSugarName(first))
    findings.push({ code: "zero_sugar_but_sugar_ingredient", nutrients: ["total_sugars"], detail: { first, carbs: s(carbs), sugars: s(sugars) } });

  const salt = saltSodiumCheck(nutrients, basis);
  if (salt) findings.push(salt);
  findings.push(...labelFindings);

  const state: SanityState = findings.length ? "suspicious" : energyChecked || (sugars && carbs) ? "consistent" : "insufficient_data";
  return { version: SANITY_VERSION, state, basis, findings };
}

export const isSuspicious = (nutrients: NutrientRecord[], ingredients?: string | null, label?: LabelText) => checkSanity(nutrients, ingredients, label).state === "suspicious";
