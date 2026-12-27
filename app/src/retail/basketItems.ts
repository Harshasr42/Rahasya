// What the customer's page knows about each item: what the shop's code said, plus what OUR lookup answered. Pure.
// An allergen from any place (record, unconfirmed match, what a private link stored, a loose item's name) is kept;
// "nothing found" is only possible for a confirmed record with an ingredient list we can read.
import type { BasketItem, CardBody } from "./billCard";
import type { CodeItem } from "./basketCode";
import { decodeBasket } from "./basketCode";
import type { Line } from "./basket";
import { lookupOf } from "./liveLookup";
import { itemName } from "./billFacts";
import { fitInput, type Current } from "@/lib/productView";
import { checkSanity } from "@/nutrition/sanity";

export type Answer =
  | { k: "looking" }
  | { k: "busy" }
  | { k: "none" }
  /** Something matched, but not surely this packet: it may warn, never clear. */
  | { k: "unsure"; current: Current | null }
  | { k: "found"; current: Current };
export type Answers = Record<string, Answer | undefined>;

export interface Item extends CodeItem {
  id: string;
  title: string;
  /** null: no barcode, so nothing to look up. */
  answer: Answer | null;
  /** What the shop's private link recorded about this item. */
  stored: BasketItem | null;
}
/** One item for the family check. `unknown`: words here can warn, but their absence proves nothing. */
export interface CheckItem {
  name: string;
  ing: string | null;
  allergens?: string[];
  traces?: string[];
  suspicious?: boolean;
  amounts: BasketItem["amounts"];
  unknown?: boolean;
  /** false: the words may warn, never clear (one person's entry, a web page, another pack). */
  clears?: boolean;
  estimated?: boolean;
}

function make(c: CodeItem, i: number, answers: Answers, stored: BasketItem | null): Item {
  const answer = c.code ? (answers[c.code] ?? { k: "looking" as const }) : null;
  const base = { ...c, id: `i${i}`, answer, stored };
  return { ...base, title: (answer?.k === "found" && itemName(toLine({ ...base, title: "" }))) || c.name || stored?.name || (answer?.k === "unsure" && answer.current?.product.name) || `Item ${c.code ?? ""}`.trim() };
}
export const basketItems = (code: CodeItem[], answers: Answers): Item[] => code.map((c, i) => make(c, i, answers, null));

/** The codes a private link's basket holds; links made before Phase 3 have only names and stored items. */
export function cardCode(card: CardBody): CodeItem[] {
  const d = card.code ? decodeBasket(card.code, true) : null;
  if (d?.k === "ok") return d.items;
  const missing = card.facts.flatMap((f) => (f.kind === "missing" && "nutrientId" in f && f.nutrientId === null && "item" in f && typeof f.item === "string" ? [f.item] : []));
  return [
    ...(card.basket ?? []).map((b): CodeItem => ({ code: b.code, name: b.name, loose: false, qty: b.qty, weight: null })),
    ...missing.map((name): CodeItem => ({ code: null, name, loose: false, qty: 1, weight: null })),
  ];
}
export function cardItems(card: CardBody, answers: Answers): Item[] {
  const basket = card.basket ?? [];
  return cardCode(card).map((c, i) => make(c, i, answers, basket.find((b) => (c.code ? b.code === c.code : b.name === c.name)) ?? null));
}

/** The item as a bill line, so amounts and sources come from the same code as the shop's screens. */
export function toLine(i: Item): Line {
  return {
    id: i.id,
    barcode: i.code ?? "",
    qty: i.qty,
    item: null,
    manualPricePaise: null,
    manualName: i.title || i.name,
    lookup: i.answer?.k === "found" ? lookupOf(i.answer.current) : { k: "unidentified" },
    ...(i.weight ? { bill: { suggestedName: null, packText: null, soldWeight: i.weight, isFood: null } } : {}),
    identityConfirmedBy: "barcode",
  };
}

export function checkItems(items: Item[]): CheckItem[] {
  return items.map((i) => {
    const cur = i.answer && "current" in i.answer ? i.answer.current : null;
    const known = i.answer?.k === "found" || (!i.code && !!i.stored);
    const words = cur ? fitInput(cur) : null;
    const texts = [...new Set([words?.ingredients, i.stored?.ing].filter((x): x is string => !!x?.trim()))];
    const suspicious = (cur && checkSanity(cur.nutrients, cur.ingredients ?? null).state === "suspicious") || i.stored?.suspicious;
    return {
      name: i.title,
      // An unknown item's own name can name the allergen ("Groundnut oil").
      ing: (known ? texts : [i.name ?? i.title, ...texts]).join(". ") || null,
      allergens: [...(words?.allergenTags ?? []), ...(i.stored?.allergens ?? [])],
      traces: [...(words?.tracesTags ?? []), ...(i.stored?.traces ?? [])],
      ...(suspicious ? { suspicious: true } : {}),
      amounts: i.stored?.amounts ?? {},
      ...(known ? {} : { unknown: true }),
      ...(words && !words.clears ? { clears: false } : {}),
      ...(words?.estimated ? { estimated: true } : {}),
    };
  });
}
