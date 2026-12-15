// Basket-to-family: pure helpers behind the end-of-bill share. No customer data anywhere in here.
// - buildBasket: confirmed bill lines → the optional per-product payload of the share card
// - basketInsights: three takeaways (staples vs treats, top-2 sugar / sodium contributors from the engine's facts)
// - swapsFor: 1–2 same-category swaps from the existing findAlternatives, run server-side on the catalogue
import Decimal from "decimal.js";
import { amountsFor } from "@/family/amounts";
import { TRACKED, type TrackedNutrient } from "@/family/model";
import { findAlternatives } from "@/nutrition/alternatives";
import type { CatalogueProduct } from "@/types/catalogue";
import { confirmedBy, type Line } from "./basket";
import { itemName } from "./billFacts";
import type { BasketItem, CardBody } from "./billCard";

export const MAX_BASKET = 40;

export function buildBasket(lines: Line[]): BasketItem[] {
  const out: BasketItem[] = [];
  for (const l of lines) {
    if (out.length >= MAX_BASKET) break;
    if (l.lookup.k !== "nutrition" || !confirmedBy(l)) continue;
    const { product, nutrients } = l.lookup;
    const amounts = Object.fromEntries(TRACKED.map((id) => [id, null])) as Record<TrackedNutrient, string | null>;
    if (product.netQty && product.netUnit) {
      const a = amountsFor(nutrients, { kind: "quantity", value: product.netQty, unit: product.netUnit });
      for (const id of TRACKED) amounts[id] = a[id].value === null ? null : new Decimal(a[id].value).toDecimalPlaces(3, Decimal.ROUND_HALF_UP).toString();
    }
    out.push({ name: itemName(l).slice(0, 60), qty: l.qty, cat: l.item?.category.slice(0, 40) ?? null, ref: l.lookup.ref ?? null, code: /^\d{8,14}$/.test(l.barcode) ? l.barcode : null, ing: l.lookup.ingredients?.slice(0, 400) ?? null, amounts });
  }
  return out;
}

export type Kind = "staple" | "treat" | "other";
const TREAT = /cadbury|dairy milk|kitkat|oreo|lays|kurkure|pepsi|coke|choco|biscuit|cookie|candy|sweet|toffee|cola|soda|soft drink|juice|beverage|health drink|chips|namkeen|wafer|cake|ice.?cream|jam|noodle|frooti|boost|bourbon|good day/i;
const STAPLE = /rice|atta|flour|wheat|dal\b|dhal|lentil|millet|ragi|oil|ghee|milk|curd|egg|salt|groundnut|peanut|loose|vegetable|fruit/i;
/** A name/category guess, shown as "by name". Treat wins over staple (a "chocolate milk" is a treat). */
export const kindOf = (name: string, cat: string | null): Kind => {
  const s = `${name} ${cat ?? ""}`;
  return TREAT.test(s) ? "treat" : STAPLE.test(s) ? "staple" : "other";
};

export interface Contributor {
  item: string;
  display: string;
}
export interface Takeaways {
  balance: Record<Kind, number>;
  topSugar: Contributor[];
  topSodium: Contributor[];
}

const top2 = (card: CardBody, id: "total_sugars" | "sodium"): Contributor[] =>
  card.facts
    .filter((f): f is Extract<(typeof card.facts)[number], { kind: "item_amount" }> => f.kind === "item_amount" && f.nutrientId === id)
    .sort((a, b) => new Decimal(b.value).cmp(a.value))
    .slice(0, 2)
    .map((f) => ({ item: f.item, display: f.display }));

export function basketInsights(card: CardBody): Takeaways {
  const balance: Record<Kind, number> = { staple: 0, treat: 0, other: 0 };
  for (const b of card.basket ?? []) balance[kindOf(b.name, b.cat)] += b.qty;
  return { balance, topSugar: top2(card, "total_sugars"), topSodium: top2(card, "sodium") };
}

export interface Swap {
  forItem: string;
  name: string;
  from: string;
  to: string;
}

/** Up to 2 swaps for the biggest sugar contributor that has a catalogue record, from the existing alternatives engine. */
export function swapsFor(card: CardBody, catalogue: CatalogueProduct[]): Swap[] {
  const sugar = top2(card, "total_sugars");
  for (const c of sugar) {
    const b = (card.basket ?? []).find((x) => x.name === c.item && x.ref);
    const original = b && catalogue.find((p) => p.id === b.ref);
    if (!original) continue;
    const r = findAlternatives({
      original: { id: original.id, name: original.name, brand: original.brand, variant: original.variant, category: original.category, barcode: original.barcode, nutrients: original.nutrients },
      catalogue,
      goal: "total_sugars",
      portion: { value: "100", unit: "g" },
    });
    if (r.status === "ok" && r.candidates.length)
      return r.candidates.slice(0, 2).map((k) => ({ forItem: c.item, name: `${k.product.brand} ${k.product.name}`.trim(), from: k.goal.original.display, to: k.goal.alternative.display }));
  }
  return [];
}
