// Layer 5: the estimate of last resort. Pure code, no AI arithmetic: AI at most copies an ingredient list or names a food.
// A. From an ingredient list: it is printed in descending order of weight (FSSAI L&D 2020, reg. 5(2)), and some shares are
//    printed too. That bounds every ingredient's share, so each nutrient gets a lowest and a highest possible value. A
//    nutrient whose bounds are too far apart is left out ("cannot tell") instead of being given a misleading middle.
//    Only energy, carbohydrate and protein are estimated this way. Checked against 97 real Indian labels (2026-12-27),
//    their middle value was within 25 % of the label 73-84 % of the time; sugar, fat and saturated fat only 21-42 %, and
//    a little more or less salt changes sodium completely. Those stay "cannot tell": they are what families watch most.
// B. From a named common food: USDA's typical value, with small / medium / large portions.
import { COMMON_FOODS, INGREDIENT_FOODS, PER100_ORDER, type CommonFood, type IngredientFood } from "@/data/refs/commonFoods";
import { decodeIngredients, splitIngredients } from "@/nutrition/labelIntel";
import { tokens } from "@/products/normalise";
import type { NutrientId, NutrientRecord } from "@/types/nutrition";
import type { LayerResult } from "../merger";

type EstimateId = (typeof PER100_ORDER)[number];
const UNIT = (id: NutrientId) => (id === "energy" ? "kcal" : id === "sodium" ? "mg" : "g");

function record(id: EstimateId, value: number, ref: string, at: string, range?: { low: number; high: number }): NutrientRecord {
  const d = (n: number) => String(id === "energy" || id === "sodium" ? Math.round(n) : Math.round(n * 10) / 10);
  return {
    nutrientId: id,
    printedName: id,
    declaredValue: d(value),
    declaredUnit: UNIT(id),
    basis: "per_100g",
    servingQty: null,
    servingUnit: null,
    netQty: null,
    netUnit: null,
    piecesPerServing: null,
    pieceWeight: null,
    normalised: null,
    source: "estimate",
    extractionState: "external_record",
    evidenceStatus: "estimated",
    unavailableReason: null,
    productId: ref,
    variantId: ref,
    capturedAt: at,
    ...(range ? { range: { low: d(range.low), high: d(range.high) } } : {}),
  };
}

// ---------------------------------------------------------------- A. ingredient order
/** Our assumption, not a rule: additives, flavours and vitamins make up at most this share each. */
const ADDITIVE_MAX = 0.05;
const SMALL = /flavou?r|vitamin|mineral|yeast|raising|leavening|baking (soda|powder)|enzyme|conditioner|improver|colou?r|stabili|emulsif|preservative|antioxidant|acidity|thicken|sweetener|bicarbonate|lecithin/i;
const ZERO = /^(water|salt|iodi[sz]ed salt|edible (common )?salt|common salt|rock salt|black salt)$/;
const ALIASES = INGREDIENT_FOODS.flatMap((f) => f.words.map((w) => ({ f, key: ` ${tokens(w).join(" ")} ` }))).sort((a, b) => b.key.length - a.key.length);

type Part = { food: IngredientFood | null; zero: boolean; cap: number; share: number | null };
function readPart(line: string): Part {
  // A share counts for this ingredient only outside brackets, or in brackets of its own: "Wheat flour (62%)".
  const own = line.replace(/\(\s*(\d+(?:\.\d+)?)\s*%\s*\)/g, " $1% ");
  const outside = own.replace(/[([{].*?[)\]}]/g, " ");
  const share = /(\d+(?:\.\d+)?)\s*%/.exec(outside)?.[1];
  const words = (s: string) => ` ${tokens(s.replace(/\d+(?:\.\d+)?\s*%/g, " ")).join(" ")} `;
  const find = (s: string) => ALIASES.find((a) => words(s).includes(a.key))?.f ?? null;
  const zero = ZERO.test(words(outside).trim());
  const additive = !zero && (SMALL.test(outside) || !!decodeIngredients(line)?.lines.every((l) => l.kind === "additive" || l.kind === "class"));
  // "Vegetable oil (palm)": the bracket is more exact than the group name in front of it.
  const inner = /[([{](.*?)[)\]}]/.exec(own)?.[1] ?? "";
  const named = find(outside);
  const food = zero || additive ? null : named?.id === "vegetable_oil" && /palm/i.test(inner) ? INGREDIENT_FOODS.find((f) => f.id === "palm")! : named;
  return { food, zero: zero || additive, cap: additive ? ADDITIVE_MAX : 1, share: share ? Number(share) / 100 : null };
}

/** Highest value of Σ share × content for shares that fall in list order, keep the printed shares and add up to 1. Shares
 *  of neighbouring runs are only bounded, not compared, so the true value is never outside the result. */
function highest(parts: Part[], content: number[]): number | null {
  const upper: number[] = [];
  const lower: number[] = [];
  let u = 1;
  parts.forEach((p, i) => ((u = Math.min(u, p.cap, p.share ?? 1)), (upper[i] = u)));
  let l = 0;
  for (let i = parts.length - 1; i >= 0; i--) lower[i] = l = Math.min(upper[i], Math.max(l, parts[i].share ?? 0));
  let left = 1 - lower.reduce((a, b) => a + b, 0);
  if (left < -0.02) return null; // printed shares add up to more than the whole
  let total = lower.reduce((a, b, i) => a + b * content[i], 0);
  // Within a run of equal bounds the extreme mixes are "the first k at the top". Their upper hull gives gain per weight.
  const steps: { weight: number; gain: number }[] = [];
  for (let i = 0; i < parts.length; ) {
    let j = i;
    while (j < parts.length && upper[j] === upper[i] && lower[j] === lower[i]) j++;
    const room = upper[i] - lower[i];
    for (let from = i; room > 0 && from < j; ) {
      let best = from + 1;
      let rate = -Infinity;
      for (let k = from + 1, sum = 0; k <= j; k++) {
        sum += content[k - 1];
        if (sum / (k - from) >= rate) [rate, best] = [sum / (k - from), k];
      }
      steps.push({ weight: room * (best - from), gain: rate });
      from = best;
    }
    i = j;
  }
  for (const s of steps.sort((a, b) => b.gain - a.gain)) {
    const w = Math.min(s.weight, Math.max(0, left));
    total += w * s.gain;
    left -= w;
  }
  return left > 0.02 ? null : total;
}

const FROM_LIST: readonly EstimateId[] = ["energy", "protein", "carbohydrate"];
/** Shares are weighed before cooking; baking and frying lose water, so the finished food can hold a little more of each. */
const COOKING = { low: 0.95, high: 1.15 };
/** Widest useful gap: a quarter either side of the middle, or a small absolute amount. */
const WIDE = { energy: 60, other: 5 };
const MOST = (id: EstimateId) => (id === "energy" ? 900 : 100);

export function estimateFromIngredients(text: string | null, at = new Date().toISOString()): LayerResult | null {
  const lines = text ? splitIngredients(text) : [];
  if (!lines.length) return null;
  const parts = lines.map(readPart);
  if (!parts.some((p) => p.food)) return null;
  const nutrients: NutrientRecord[] = [];
  for (const id of FROM_LIST) {
    const n = PER100_ORDER.indexOf(id);
    const bounds = parts.map((p): [number, number] => {
      if (p.zero) return [0, 0];
      const v = p.food?.per100[n];
      return v != null ? [v, v] : [0, MOST(id)];
    });
    const high = highest(parts, bounds.map((b) => b[1]));
    const low = highest(parts, bounds.map((b) => -b[0]));
    if (high === null || low === null) return null;
    const mid = (high - low) / 2;
    const range = { low: Math.max(0, -low * COOKING.low), high: Math.min(MOST(id), high * COOKING.high) };
    if (high + low <= Math.max(mid / 2, 2 * (id === "energy" ? WIDE.energy : WIDE.other))) nutrients.push(record(id, mid, "est:ingredients", at, range));
  }
  return nutrients.length ? { layer: 5, origin: "estimate", product: {}, nutrients, ingredients: null } : null;
}

// ---------------------------------------------------------------- B. a named food
const all = (per100: readonly (number | null)[], ref: string, at: string) => PER100_ORDER.flatMap((id, i) => (per100[i] === null ? [] : [record(id, per100[i]!, ref, at)]));

/** Common foods whose name or other words contain every word typed (the last one may be half typed). Best first. */
export function findCommonFoods(query: string, limit = 6): CommonFood[] {
  const q = tokens(query);
  if (!q.length) return [];
  return COMMON_FOODS.flatMap((f) => {
    const name = tokens(f.name);
    const hay = [...name, ...tokens(f.words)];
    if (!q.every((w, i) => hay.some((h) => h === w || (i === q.length - 1 && h.startsWith(w))))) return [];
    return [{ f, score: q.filter((w) => name.includes(w)).length * 10 - name.length }];
  })
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)
    .map((x) => x.f);
}
export const commonFood = (id: string) => COMMON_FOODS.find((f) => f.id === id) ?? null;
export function estimateFromFood(f: CommonFood, at = new Date().toISOString()): LayerResult {
  return { layer: 5, origin: "estimate", product: { name: f.name }, nutrients: all(f.per100, `usda:${f.fdcId}`, at), ingredients: null };
}

/** A pack of one plain food (rice, toor dal, sunflower oil) needs no nutrition table by law; USDA's value stands in. */
export function estimateStaple(ingredients: string | null, name: string | null, at = new Date().toISOString()): LayerResult | null {
  const lines = ingredients ? splitIngredients(ingredients) : [];
  if (lines.length > 1) return null;
  // Without a list, the product name must BE the food ("Toor Dal"), not merely contain it ("Rice Crackers").
  const exact = (s: string) => INGREDIENT_FOODS.find((f) => f.staple && f.words.some((w) => tokens(w).join(" ") === tokens(s).join(" "))) ?? null;
  const food = exact((lines[0] ?? name ?? "").replace(/\(.*?\)|\d+(\.\d+)?\s*%/g, " "));
  return food ? { layer: 2, origin: "estimate", product: {}, nutrients: all(food.per100, `usda:${food.fdcId}`, at), ingredients: null } : null;
}
