// Data-sanity checks (SANITY_V1). Pure and deterministic. A record is FLAGGED, never rejected or changed: the original
// values are kept, the reason is shown ("Looks inconsistent — check the packet"), and a suspicious record is never
// ranked as an alternative. Everything here is approximate by design: it catches records that cannot be right, not
// records that are merely rounded.
import Decimal from "decimal.js";
import type { Basis, NutrientId, NutrientRecord } from "@/types/nutrition";

export const SANITY_VERSION = "SANITY_V1";

export type SanityState = "consistent" | "suspicious" | "insufficient_data";
export type SanityCode =
  | "sugars_exceed_carbohydrate"
  | "saturated_exceeds_fat"
  | "trans_exceeds_fat"
  | "added_exceeds_total_sugars"
  | "impossible_amount"
  | "energy_mismatch"
  | "zero_sugar_but_sugar_ingredient";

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

/** Grams (or kcal for energy) of one nutrient on the chosen basis; null when not declared or not convertible. */
function amount(rows: NutrientRecord[], id: NutrientId, basis: Basis): Decimal | null {
  const r = rows.find((n) => n.nutrientId === id && n.basis === basis && n.declaredValue !== null && n.declaredUnit);
  if (!r) return null;
  let v: Decimal;
  try {
    v = new Decimal(r.declaredValue!);
  } catch {
    return null;
  }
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

export function checkSanity(nutrients: NutrientRecord[], ingredientsText?: string | null): SanityResult {
  const basis = pickBasis(nutrients);
  const findings: SanityFinding[] = [];
  if (!basis) return { version: SANITY_VERSION, state: "insufficient_data", basis: null, findings };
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

  const state: SanityState = findings.length ? "suspicious" : energyChecked || (sugars && carbs) ? "consistent" : "insufficient_data";
  return { version: SANITY_VERSION, state, basis, findings };
}

export const isSuspicious = (nutrients: NutrientRecord[], ingredients?: string | null) => checkSanity(nutrients, ingredients).state === "suspicious";
