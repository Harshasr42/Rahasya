// Deterministic facts about a bill, each with a stable fact id. ONLY these are ever sent to the AI, and every number
// an AI insight may use must appear in a cited fact. No customer data (phone, name) is ever part of a fact.
// Arithmetic: the engine over the whole amount bought (purchase()), Decimal. Basket totals cover only items with known values and say so.
import Decimal from "decimal.js";
import { calculate } from "@/nutrition/engine";
import { formatNutrient, type DisplayUnit } from "@/nutrition/format";
import { checkSanity } from "@/nutrition/sanity";
import { displayName } from "@/lib/productView";
import type { NutrientId } from "@/types/nutrition";
import { confirmedBy, purchase, type Line } from "./basket";

export const FACT_NUTRIENTS = ["total_sugars", "sodium", "saturated_fat"] as const satisfies readonly NutrientId[];
export type FactNutrient = (typeof FACT_NUTRIENTS)[number];

export type BillFact =
  /** One item's contribution: everything bought on that line. */
  | { id: string; kind: "item_amount"; item: string; nutrientId: FactNutrient; value: string; unit: "g" | "mg"; display: string; qty: number }
  /** Sum over the items whose value is known; `missingItems` > 0 means the total is partial. */
  | { id: string; kind: "basket_total"; nutrientId: FactNutrient; value: string; unit: "g" | "mg"; display: string; knownItems: number; missingItems: number }
  | { id: string; kind: "missing"; item: string; nutrientId: FactNutrient | null }
  | { id: string; kind: "suspicious"; item: string };

const shown = (g: Decimal, id: FactNutrient): { value: string; unit: "g" | "mg"; display: string } => {
  if (id === "sodium") {
    const mg = g.mul(1000);
    return { value: mg.toDecimalPlaces(0, Decimal.ROUND_HALF_UP).toString(), unit: "mg", display: formatNutrient(mg, "mg") };
  }
  return { value: g.toDecimalPlaces(1, Decimal.ROUND_HALF_UP).toString(), unit: "g", display: formatNutrient(g, "g") };
};

/** Grams of one nutrient in everything bought on this line (packs × pack size, or the weight sold). */
function boughtGrams(l: Line, id: FactNutrient): Decimal | null {
  if (l.lookup.k !== "nutrition") return null;
  const p = purchase(l);
  const bought = p.kind === "weighed" ? { value: p.amount, unit: p.unit } : p.total && p.pack ? { value: p.total, unit: p.pack.unit } : null;
  if (!bought) return null;
  for (const r of l.lookup.nutrients.filter((n) => n.nutrientId === id && n.declaredValue !== null)) {
    const c = calculate(r, { kind: "quantity", value: bought.value.toString(), unit: bought.unit });
    if (c.blocked) continue;
    const unit = c.unit as DisplayUnit;
    return unit === "mg" ? c.value.div(1000) : unit === "mcg" ? c.value.div(1_000_000) : unit === "g" ? c.value : null;
  }
  return null;
}

/** Longest name a fact or a share link carries. */
export const NAME_MAX = 60;
const clip = (s: string) => (s.length <= NAME_MAX ? s : `${s.slice(0, NAME_MAX - 1).replace(/[\ud800-\udbff]$/, "").trimEnd()}…`);

/** A product's name is used only once the line's identity is confirmed (barcode or the user's Yes). */
export const itemName = (l: Line) =>
  clip((l.lookup.k === "nutrition" && confirmedBy(l) ? displayName(l.lookup.product.brand, l.lookup.product.name) : "") || l.item?.name || l.manualName || `Item ${l.barcode}`);

export function billFacts(lines: Line[]): BillFact[] {
  const facts: BillFact[] = [];
  let n = 0;
  const next = () => `f${++n}`;
  const sums = new Map<FactNutrient, { g: Decimal; known: number; missing: number }>(FACT_NUTRIENTS.map((id) => [id, { g: new Decimal(0), known: 0, missing: 0 }]));
  for (const l of lines) {
    const item = itemName(l);
    if (l.lookup.k !== "nutrition" || !confirmedBy(l)) {
      facts.push({ id: next(), kind: "missing", item, nutrientId: null });
      FACT_NUTRIENTS.forEach((id) => sums.get(id)!.missing++);
      continue;
    }
    if (checkSanity(l.lookup.nutrients).state === "suspicious") facts.push({ id: next(), kind: "suspicious", item });
    for (const id of FACT_NUTRIENTS) {
      const g = boughtGrams(l, id);
      const s = sums.get(id)!;
      if (g === null) {
        facts.push({ id: next(), kind: "missing", item, nutrientId: id });
        s.missing++;
        continue;
      }
      s.g = s.g.plus(g);
      s.known++;
      facts.push({ id: next(), kind: "item_amount", item, nutrientId: id, qty: l.qty, ...shown(g, id) });
    }
  }
  for (const id of FACT_NUTRIENTS) {
    const s = sums.get(id)!;
    if (s.known) facts.push({ id: next(), kind: "basket_total", nutrientId: id, knownItems: s.known, missingItems: s.missing, ...shown(s.g, id) });
  }
  return facts;
}

const CARD_TOP = 5;
/**
 * What the picture card and the share link need from the facts: the biggest sources (sugar, sodium) and every item with
 * no record. Keeps a long bill small enough to share without dropping an item from the customer's checks.
 */
export function cardFacts(facts: BillFact[]): BillFact[] {
  const top = (["total_sugars", "sodium"] as const).flatMap((id) =>
    facts
      .filter((f): f is Extract<BillFact, { kind: "item_amount" }> => f.kind === "item_amount" && f.nutrientId === id)
      .sort((a, b) => new Decimal(b.value).cmp(a.value))
      .slice(0, CARD_TOP),
  );
  return [...top, ...facts.filter((f) => f.kind === "missing" && f.nutrientId === null)];
}

/** One line per fact, as sent to the AI (no customer data, no prices). */
const WORD: Record<string, string> = { total_sugars: "total sugar", sodium: "sodium", saturated_fat: "saturated fat" };
const word = (id: string) => WORD[id] ?? id.replace(/_/g, " ");
export function factLine(f: BillFact): string {
  switch (f.kind) {
    case "item_amount":
      return `${f.id}: ${f.item} × ${f.qty} — ${word(f.nutrientId)} ${f.display} in total`;
    case "basket_total":
      return `${f.id}: whole bill ${word(f.nutrientId)} ${f.display} (counted from ${f.knownItems} item(s); ${f.missingItems} item(s) have no value for it)`;
    case "missing":
      return `${f.id}: ${f.item} — ${f.nutrientId ? word(f.nutrientId) : "nutrition values"} not available`;
    case "suspicious":
      return `${f.id}: ${f.item} — record looks internally inconsistent`;
  }
}
