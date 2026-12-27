// Basket-to-family: pure helpers behind the end-of-bill share. No customer data anywhere in here.
// - buildBasket: confirmed bill lines → the optional per-product payload of the share card
// - basketInsights: three takeaways (staples vs treats, top-2 sugar / sodium contributors from the engine's facts)
// - swapsFor: 1–2 same-category swaps from the existing findAlternatives, run server-side on the catalogue
import Decimal from "decimal.js";
import { amountsFor } from "@/family/amounts";
import { OFF_ALLERGEN_TAG } from "@/data/refs/dietTerms";
import { findAlternatives } from "@/nutrition/alternatives";
import { checkSanity } from "@/nutrition/sanity";
import type { CatalogueProduct } from "@/types/catalogue";
import { confirmedBy, type Line } from "./basket";
import { itemName } from "./billFacts";
import type { BasketItem, CardBody } from "./billCard";

const ING_MAX = 4000;
/** Bytes for the basket inside a share link (the link holds 64 KB in all). */
const BASKET_BYTES = 36_000;
const known = (tags?: string[]) => (tags ?? []).filter((x) => x in OFF_ALLERGEN_TAG);

/**
 * Every confirmed line. An ingredient list that does not fit is left out WHOLE, so the family check then says "Check"
 * instead of reading half a list.
 */
export function buildBasket(lines: Line[]): BasketItem[] {
  const out: BasketItem[] = [];
  for (const l of lines) {
    if (l.lookup.k !== "nutrition" || !confirmedBy(l)) continue;
    const { product, nutrients, ingredients, allergenTags, tracesTags, ref } = l.lookup;
    const added = product.netQty && product.netUnit ? amountsFor(nutrients, { kind: "quantity", value: product.netQty, unit: product.netUnit }).added_sugars.value : null;
    const [allergens, traces] = [known(allergenTags), known(tracesTags)];
    out.push({
      name: itemName(l),
      qty: l.qty,
      kind: kindOf(product),
      ref: ref ?? null,
      code: /^\d{8,14}$/.test(l.barcode) ? l.barcode : null,
      ing: ingredients && ingredients.length <= ING_MAX ? ingredients : null,
      ...(allergens.length ? { allergens } : {}),
      ...(traces.length ? { traces } : {}),
      ...(checkSanity(nutrients, ingredients ?? null).state === "suspicious" ? { suspicious: true } : {}),
      amounts: added === null ? {} : { added_sugars: new Decimal(added).toDecimalPlaces(3, Decimal.ROUND_HALF_UP).toString() },
    });
  }
  const bytes = (x: unknown) => new TextEncoder().encode(JSON.stringify(x)).length;
  let size = bytes(out);
  for (const b of [...out].sort((a, z) => (z.ing?.length ?? 0) - (a.ing?.length ?? 0))) {
    if (size <= BASKET_BYTES || !b.ing) break;
    size -= bytes(b.ing) - 4; // "null"
    b.ing = null;
  }
  return out;
}

export type Kind = "staple" | "treat" | "other";
const TREAT = /\b(sugary|sweet|salty)[ -]snacks?\b|\b(biscuits?|cookies?|chocolates?|cand(y|ies)|confectioner(y|ies)|sweets|desserts?|cakes?|pastries|wafers?|chips|crisps|namkeens?|sodas?|colas?|(carbonated|sweetened|soft|health)[ -](drinks?|beverages?)|ice[ -]creams?|instant[ -]noodles?|jams?)\b/;
const STAPLE = /\b(rices?|attas?|flours?|wheats?|pulses|dals?|lentils?|legumes?|millets?|semolinas?|(vegetable|cooking|edible)[ -]oils?|ghees?|milks?|curds?|yogurts?|eggs?|salts?|vegetables|fruits)\b/;
/** From the record's own category (never the name): null when it has none. Treat wins ("milk-chocolates"). */
export const kindOf = (p: { category?: string | null; categoryTags?: string[] }): Kind | null => {
  const cats = [p.category, ...(p.categoryTags ?? [])].filter((c): c is string => !!c?.trim()).map((c) => c.toLowerCase().replace(/^[a-z]{2}:/, ""));
  if (!cats.length) return null;
  return cats.some((c) => TREAT.test(c)) ? "treat" : cats.some((c) => STAPLE.test(c)) ? "staple" : "other";
};

export interface Contributor {
  item: string;
  display: string;
}
export interface Takeaways {
  /** Packs per kind, over the items whose record has a category; null when none has. */
  balance: Record<Kind, number> | null;
  /** Items with no record: nothing about them was checked. */
  notChecked: string[];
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
  const sorted = (card.basket ?? []).filter((b) => b.kind);
  for (const b of sorted) balance[b.kind!] += b.qty;
  const notChecked = card.facts.flatMap((f) => (f.kind === "missing" && "nutrientId" in f && f.nutrientId === null && "item" in f && typeof f.item === "string" ? [f.item] : []));
  return { balance: sorted.length ? balance : null, notChecked, topSugar: top2(card, "total_sugars"), topSodium: top2(card, "sodium") };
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
