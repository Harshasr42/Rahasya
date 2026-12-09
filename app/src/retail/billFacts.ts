// Deterministic facts about a bill, each with a stable fact id. ONLY these are ever sent to the AI, and every number
// an AI insight may use must appear in a cited fact. No customer data (phone, name) is ever part of a fact.
// Arithmetic: the engine (per pack) × quantity, Decimal. Basket totals cover only items with known values and say so.
import Decimal from "decimal.js";
import { calculate } from "@/nutrition/engine";
import { formatNutrient, type DisplayUnit } from "@/nutrition/format";
import { checkSanity } from "@/nutrition/sanity";
import { displayName } from "@/lib/productView";
import type { NutrientId } from "@/types/nutrition";
import { confirmedBy, type Line } from "./basket";

export const FACT_NUTRIENTS = ["total_sugars", "sodium", "saturated_fat"] as const satisfies readonly NutrientId[];
export type FactNutrient = (typeof FACT_NUTRIENTS)[number];

export type BillFact =
  /** One item's contribution: amount per pack × quantity bought. */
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

function perPackGrams(l: Line, id: FactNutrient): Decimal | null {
  if (l.lookup.k !== "nutrition") return null;
  const { nutrients, product } = l.lookup;
  if (!product.netQty || !product.netUnit) return null;
  for (const r of nutrients.filter((n) => n.nutrientId === id && n.declaredValue !== null)) {
    const c = calculate(r, { kind: "quantity", value: product.netQty, unit: product.netUnit });
    if (c.blocked) continue;
    const unit = c.unit as DisplayUnit;
    return unit === "mg" ? c.value.div(1000) : unit === "mcg" ? c.value.div(1_000_000) : unit === "g" ? c.value : null;
  }
  return null;
}

/** A product's name is used only once the line's identity is confirmed (barcode or the user's Yes). */
export const itemName = (l: Line) =>
  (l.lookup.k === "nutrition" && confirmedBy(l) ? displayName(l.lookup.product.brand, l.lookup.product.name) : "") || l.item?.name || l.manualName || `Item ${l.barcode}`;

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
      const g = perPackGrams(l, id);
      const s = sums.get(id)!;
      if (g === null) {
        facts.push({ id: next(), kind: "missing", item, nutrientId: id });
        s.missing++;
        continue;
      }
      const total = g.mul(l.qty);
      s.g = s.g.plus(total);
      s.known++;
      facts.push({ id: next(), kind: "item_amount", item, nutrientId: id, qty: l.qty, ...shown(total, id) });
    }
  }
  for (const id of FACT_NUTRIENTS) {
    const s = sums.get(id)!;
    if (s.known) facts.push({ id: next(), kind: "basket_total", nutrientId: id, knownItems: s.known, missingItems: s.missing, ...shown(s.g, id) });
  }
  return facts;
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
