// Retail Connect — SIMULATED store billing (not a real POS). Pure, tested business logic: basket lines, integer-paise
// totals (partial when a price is unknown — never invented), nutrition summary from the SAME lookup/provenance
// pipeline as the app, and a customer-consented WhatsApp message (opened for the customer to send; never auto-sent).
import Decimal from "decimal.js";
import { z } from "zod";
import { calculate } from "@/nutrition/engine";
import { formatNutrient, type DisplayUnit } from "@/nutrition/format";
import type { NutrientId, NutrientRecord } from "@/types/nutrition";
import type { ProductInfo } from "@/contracts";
import { displayName } from "@/lib/productView";
import { parsePack } from "@/products/normalise";
import type { SoldWeight } from "./billExtraction";
import type { IdentifyStatus, MatchCandidate } from "./billIdentify";

/** What a loose item's price is for. */
export const PERS = ["kg", "L", "pc"] as const;
export type Per = (typeof PERS)[number];
export interface StoreItem {
  /** The packet's barcode, or "loose-…" for an item the shop sells by weight, volume or piece. */
  barcode: string;
  /** The store's own shelf name (item master) — nutrition never comes from here. */
  name: string;
  category: string;
  /** Per packet; per kg, litre or piece for a loose item. */
  pricePaise: number;
  /** Loose items only. */
  per?: Per;
}

/** Where a record's values come from. */
export type RecordSource = "open_food_facts" | "catalogue" | "community" | "sample";

export type Lookup =
  | { k: "pending" }
  /** `ref`: the catalogue id when the record came from the catalogue (to save it for later). */
  | { k: "nutrition"; product: ProductInfo; nutrients: NutrientRecord[]; missing: NutrientId[]; source: RecordSource; ingredients?: string | null; allergenTags?: string[]; tracesTags?: string[]; ref?: string }
  | { k: "no_nutrition"; product: ProductInfo | null }
  | { k: "unidentified" }
  | { k: "failed"; reason: "rate_limited" | "service_unavailable" | "offline" | "unavailable" }
  /** Bill line: candidates from the bill name. Nothing about a candidate is used until the user taps Yes. */
  | { k: "match"; status: IdentifyStatus; candidates: MatchCandidate[]; tries?: number }
  /** The user confirmed what it is, but no nutrition record exists for it. */
  | { k: "identified_no_record"; label: string }
  /** The user said it has no packet label (loose item). Their choice, never ours. */
  | { k: "loose" };

/** What the bill printed for a line (besides name and price). suggestedName is the bill reader's guess, shown as such. */
export interface BillInfo {
  suggestedName: string | null;
  packText: string | null;
  soldWeight: SoldWeight | null;
  isFood: boolean | null;
}

export interface Line {
  id: string;
  barcode: string;
  qty: number;
  item: StoreItem | null;
  /** This bill's own price for the line: wins over the saved price. For a weighed line, the line's amount. */
  manualPricePaise: number | null;
  /** Operator-typed name for an item not in the item master, labelled "named by hand". */
  manualName?: string | null;
  lookup: Lookup;
  bill?: BillInfo;
  /** Who said this line is this product: a scanned barcode, or the user tapping Yes. Never a nutrition claim. */
  identityConfirmedBy?: "barcode" | "user" | null;
}

/** A barcode line is confirmed by its barcode; a bill line only once the user confirmed a match. */
export const confirmedBy = (l: Pick<Line, "barcode" | "identityConfirmedBy">): "barcode" | "user" | null => l.identityConfirmedBy ?? (isBillLine(l) ? null : "barcode");

/** What was bought, as amounts: the one place every screen, fact and card gets it from. */
export type Purchase =
  | { kind: "weighed"; amount: Decimal; unit: "g" | "ml" }
  /** total = pack × count × qty, only when the pack size is known. */
  | { kind: "packs"; qty: number; pack: { qty: Decimal; unit: "g" | "ml"; count: number } | null; total: Decimal | null };

export function purchase(l: Line): Purchase {
  const sold = l.bill?.soldWeight;
  if (sold) return { kind: "weighed", amount: new Decimal(sold.amount), unit: sold.unit };
  const printed = parsePack(l.bill?.packText);
  const rec = l.lookup.k === "nutrition" && l.lookup.product.netQty && (l.lookup.product.netUnit === "g" || l.lookup.product.netUnit === "ml") ? parsePack(`${l.lookup.product.netQty} ${l.lookup.product.netUnit}`) : null;
  const p = printed.qty ? printed : rec;
  if (!p?.qty || !p.unit) return { kind: "packs", qty: l.qty, pack: null, total: null };
  const pack = { qty: new Decimal(p.qty), unit: p.unit, count: p.count ?? 1 };
  return { kind: "packs", qty: l.qty, pack, total: pack.qty.mul(pack.count).mul(l.qty) };
}

export const BarcodeZ = z.string().regex(/^\d{8,14}$/);
/** Key of a line read from a bill photo (no barcode printed on the bill). */
export const BillKeyZ = z.string().regex(/^bill-\d{1,6}$/);
/** Key of a loose item in the shop's own list. */
export const LooseKeyZ = z.string().regex(/^loose-[a-z0-9]{1,24}$/);
export const isLoose = (l: Pick<Line, "barcode">) => LooseKeyZ.safeParse(l.barcode).success;
export const isBillLine = (l: Pick<Line, "barcode">) => BillKeyZ.safeParse(l.barcode).success;
/** ₹1,00,000: the highest price a line can hold. */
export const PRICE_MAX = 10_000_000;
export const PaiseZ = z.number().int().min(1).max(PRICE_MAX);
export const QtyZ = z.number().int().min(1).max(99);

export function addLine(lines: Line[], barcode: string, master: StoreItem[], id: string): Line[] {
  const code = BarcodeZ.parse(barcode);
  const same = lines.find((l) => l.barcode === code);
  if (same) return lines.map((l) => (l === same ? { ...l, qty: Math.min(99, l.qty + 1) } : l));
  return [...lines, { id, barcode: code, qty: 1, item: master.find((m) => m.barcode === code) ?? null, manualPricePaise: null, lookup: { k: "pending" } }];
}
/** Lines confirmed from a bill photo: name and price as printed (labelled "from bill"), nutrition looked up by name. */
export function addBillLines(lines: Line[], items: ({ name: string; qty: number; pricePaise: number | null } & Partial<BillInfo>)[], nextSeq: () => number): Line[] {
  const added = items.map((it): Line => {
    const n = nextSeq();
    return {
      id: `l${n}`,
      barcode: `bill-${n}`,
      qty: QtyZ.parse(it.qty),
      item: null,
      manualName: z.string().trim().min(1).max(60).parse(it.name),
      manualPricePaise: it.pricePaise === null ? null : PaiseZ.parse(it.pricePaise),
      lookup: { k: "pending" },
      bill: BillInfoZ.parse({ suggestedName: it.suggestedName ?? null, packText: it.packText ?? null, soldWeight: it.soldWeight ?? null, isFood: it.isFood ?? null }),
      identityConfirmedBy: null,
    };
  });
  return [...lines, ...added];
}
/** A bill line gets its real barcode (scanned at the counter): keeps the bill's name and price, looks the code up. */
export function linkBarcode(lines: Line[], id: string, barcode: string, master: StoreItem[], by: "barcode" | "user" = "barcode"): Line[] {
  const code = BarcodeZ.parse(barcode);
  const line = lines.find((l) => l.id === id);
  if (!line) return lines;
  const same = lines.find((l) => l.barcode === code);
  if (same) return lines.filter((l) => l.id !== id).map((l) => (l === same ? { ...l, qty: Math.min(99, l.qty + line.qty) } : l));
  // The price printed on the bill is what the customer paid: the store's item master only fills in a missing price.
  return lines.map((l) => (l.id === id ? { ...l, barcode: code, item: l.manualPricePaise === null ? (master.find((m) => m.barcode === code) ?? null) : null, lookup: { k: "pending" }, identityConfirmedBy: by } : l));
}
export const setQty = (lines: Line[], id: string, qty: number) => lines.map((l) => (l.id === id ? { ...l, qty: QtyZ.parse(qty) } : l));
export const removeLine = (lines: Line[], id: string) => lines.filter((l) => l.id !== id);
export const setLookup = (lines: Line[], barcode: string, lookup: Lookup) => lines.map((l) => (l.barcode === barcode ? { ...l, lookup } : l));
/** The user's answer for a bill line: a confirmed record (identityConfirmedBy "user"), or a status like "not this". */
export const setLineLookup = (lines: Line[], id: string, lookup: Lookup, by?: "user") => lines.map((l) => (l.id === id ? { ...l, lookup, ...(by ? { identityConfirmedBy: by } : {}) } : l));
export const setManualPrice = (lines: Line[], id: string, paise: number | null) =>
  lines.map((l) => (l.id === id ? { ...l, manualPricePaise: paise === null ? null : PaiseZ.parse(paise) } : l));

export const setManualName = (lines: Line[], id: string, name: string) =>
  lines.map((l) => (l.id === id ? { ...l, manualName: z.string().trim().max(60).parse(name) || null } : l));

// ---- loose items: sold by weight, volume or piece ----
export type Sale = { amount: string } | { worthPaise: number } | { qty: number };
/** 100 kg or litres: more than a counter sells at once, so a typing slip. */
const AMOUNT_MAX = 100_000;
const costOf = (ratePaise: number, amount: string) => new Decimal(ratePaise).mul(amount).div(1000).toDecimalPlaces(0, Decimal.ROUND_HALF_UP).toNumber();

/** A loose item on the bill; null when the amount is nothing, too much, or above the highest price. */
export function looseLine(id: string, item: StoreItem, sale: Sale): Line | null {
  const line: Line = { id, barcode: LooseKeyZ.parse(item.barcode), qty: 1, item, manualPricePaise: null, lookup: { k: "loose" } };
  if ("qty" in sale) return QtyZ.safeParse(sale.qty).success ? { ...line, qty: sale.qty } : null;
  // "₹20 worth": the money is exact and the weight rounds UP to a whole gram, so the customer never gets less than they paid for.
  const amount = "amount" in sale ? sale.amount : new Decimal(sale.worthPaise).mul(1000).div(item.pricePaise).toDecimalPlaces(0, Decimal.ROUND_UP).toString();
  if (!new Decimal(amount).gt(0) || new Decimal(amount).gt(AMOUNT_MAX)) return null;
  const paise = "amount" in sale ? costOf(item.pricePaise, amount) : sale.worthPaise;
  if (!PaiseZ.safeParse(paise).success) return null;
  return { ...line, manualPricePaise: paise, bill: { suggestedName: null, packText: null, soldWeight: { amount, unit: item.per === "L" ? "ml" : "g" }, isFood: true } };
}
/** The same weight at another price per kg or litre. */
export function repriceLine(l: Line, ratePaise: number): Line | null {
  if (!l.item || !l.bill?.soldWeight) return null;
  return looseLine(l.id, { ...l.item, pricePaise: PaiseZ.parse(ratePaise) }, { amount: l.bill.soldWeight.amount });
}
/** A typed weight → grams or millilitres. `big`: typed in kg or litres. */
export function parseWeight(raw: string, big: boolean): string | null {
  const s = raw.trim();
  if (!/^\d{1,6}(\.\d{1,3})?$/.test(s)) return null;
  const v = new Decimal(s).mul(big ? 1000 : 1);
  return v.gt(0) && v.lte(AMOUNT_MAX) ? v.toString() : null;
}

/** Rupees typed by the operator → integer paise; null unless it is a positive amount with at most 2 decimals. */
export function parseRupees(raw: string): number | null {
  const s = raw.trim();
  if (!/^\d{1,6}(\.\d{1,2})?$/.test(s)) return null;
  const paise = new Decimal(s).mul(100).toNumber();
  return paise >= 1 && paise <= PRICE_MAX ? paise : null;
}

// ---- S2: every lookup belongs to one bill and one session; a late answer for another bill is discarded ----
export interface LookupTicket {
  billId: string;
  sessionId: string;
  barcode: string;
}
export function applyLookup(current: { billId: string; sessionId: string; lines: Line[] }, ticket: LookupTicket, lookup: Lookup): Line[] {
  if (ticket.billId !== current.billId || ticket.sessionId !== current.sessionId) return current.lines;
  return setLookup(current.lines, ticket.barcode, lookup);
}

// ---- a stored line: item, quantity, price, lookup. No phone, consent or customer field exists in this shape (S1) ----
const Short = z.string().max(60).nullable();
export const BillInfoZ = z.object({
  suggestedName: Short,
  packText: Short,
  soldWeight: z.object({ amount: z.string().regex(/^\d{1,6}(\.\d{1,3})?$/), unit: z.enum(["g", "ml"]) }).nullable(),
  isFood: z.boolean().nullable(),
});
export const SavedLineZ = z.object({
  id: z.string().max(20),
  barcode: BarcodeZ.or(BillKeyZ).or(LooseKeyZ),
  qty: QtyZ,
  item: z.object({ barcode: z.string(), name: z.string().max(80), category: z.string().max(40), pricePaise: z.number().int(), per: z.enum(PERS).optional() }).nullable(),
  manualPricePaise: PaiseZ.nullable(),
  manualName: z.string().max(60).nullable().optional(),
  lookup: z.object({ k: z.enum(["pending", "nutrition", "no_nutrition", "unidentified", "failed", "match", "identified_no_record", "loose"]) }).passthrough(),
  bill: BillInfoZ.optional(),
  identityConfirmedBy: z.enum(["barcode", "user"]).nullable().optional(),
});
/** A lookup that was in flight when the page closed is asked again. */
export const readLines = (raw: unknown): Line[] | null => {
  const r = z.array(SavedLineZ).max(1000).safeParse(raw);
  if (!r.success) return null;
  return r.data.map((l) => (l.lookup.k === "pending" || (l.lookup.k === "match" && l.lookup.status === "pending_retry") ? { ...l, lookup: { k: "pending" } } : l)) as Line[];
};

// ---- store dashboard CSV: counts only, never a customer field ----
export interface StoreStats {
  bills: number;
  processed: number;
  identified: number;
  missing: number;
  summaries: number;
  consents: number;
}
export function statsCsv(s: StoreStats, day: string): string {
  const rows: [string, number][] = [
    ["bills", s.bills],
    ["items_processed", s.processed],
    ["items_identified", s.identified],
    ["items_needing_check", s.missing],
    ["summaries_made", s.summaries],
    ["summaries_shared_with_consent", s.consents],
  ];
  return ["date,metric,count", ...rows.map(([k, v]) => `${day},${k},${Math.max(0, Math.trunc(v))}`)].join("\n") + "\n";
}

export const unitPrice = (l: Line): { paise: number; origin: "item_master" | "manual" } | null =>
  l.manualPricePaise !== null ? { paise: l.manualPricePaise, origin: "manual" } : l.item ? { paise: l.item.pricePaise, origin: "item_master" } : null;

/** Integer paise. A line without any price is excluded and the total is marked partial. */
export function billTotal(lines: Line[]): { paise: number; partial: boolean; unpriced: number } {
  let paise = 0;
  let unpriced = 0;
  for (const l of lines) {
    const p = unitPrice(l);
    if (p) paise += p.paise * l.qty;
    else unpriced++;
  }
  return { paise, partial: unpriced > 0, unpriced };
}
/**
 * What the customer pays: the nearest whole rupee, with the difference kept to show. A bill of packets alone only ever
 * rounds down, because a packet may not be sold above its MRP.
 */
export function payable(lines: Line[]): { totalPaise: number; roundOffPaise: number; payablePaise: number; unpriced: number } {
  const { paise, unpriced } = billTotal(lines);
  const rest = paise % 100;
  const up = rest >= 50 && lines.some((l) => isLoose(l) || l.bill?.soldWeight);
  const rounded = paise - rest + (up ? 100 : 0);
  const payablePaise = rounded || paise; // a 50-paise bill is not free
  return { totalPaise: paise, roundOffPaise: payablePaise - paise, payablePaise, unpriced };
}
export const rupees = (paise: number) => `₹${(paise / 100).toFixed(2)}`;

export const KEY_NUTRIENTS: NutrientId[] = ["energy", "total_sugars", "sodium", "saturated_fat", "protein"];

export interface ProductSummary {
  barcode: string;
  name: string;
  qty: number;
  status: Lookup["k"];
  source: string | null;
  /** Per 100 g/ml as declared, and per whole packet (only when the net quantity is known). Never summed across the basket. */
  rows: { nutrientId: NutrientId; per100: string | null; perPack: string | null }[];
  basisUnit: "g" | "ml" | null;
  netQty: string | null;
  missing: NutrientId[];
}

export function productSummary(l: Line): ProductSummary {
  const shelf = l.item?.name ?? l.manualName ?? null;
  const name = l.lookup.k === "nutrition" ? displayName(l.lookup.product.brand, l.lookup.product.name) || shelf || l.barcode : (shelf ?? `Item ${l.barcode}`);
  if (l.lookup.k !== "nutrition") return { barcode: l.barcode, name, qty: l.qty, status: l.lookup.k, source: null, rows: [], basisUnit: null, netQty: null, missing: [] };
  const { nutrients, product } = l.lookup;
  const rows = KEY_NUTRIENTS.map((id) => {
    const r = nutrients.find((n) => n.nutrientId === id && n.declaredValue !== null && (n.basis === "per_100g" || n.basis === "per_100ml"));
    if (!r) return { nutrientId: id, per100: null, perPack: null };
    const unit = r.basis === "per_100g" ? "g" : "ml";
    const c100 = calculate(r, { kind: "quantity", value: "100", unit });
    const cPack = product.netQty && product.netUnit === unit ? calculate(r, { kind: "quantity", value: product.netQty, unit }) : null;
    const fmt = (c: ReturnType<typeof calculate> | null) => (c && !c.blocked ? formatNutrient(c.value, c.unit as DisplayUnit) : null);
    return { nutrientId: id, per100: fmt(c100), perPack: fmt(cPack) };
  });
  const basis = nutrients.find((n) => n.basis === "per_100g" || n.basis === "per_100ml")?.basis;
  return {
    barcode: l.barcode,
    name,
    qty: l.qty,
    status: "nutrition",
    source: l.lookup.source,
    rows,
    basisUnit: basis === "per_100ml" ? "ml" : basis === "per_100g" ? "g" : null,
    netQty: product.netQty && product.netUnit ? `${product.netQty} ${product.netUnit}` : null,
    missing: rows.filter((r) => r.per100 === null).map((r) => r.nutrientId),
  };
}

export function basketSummary(lines: Line[]) {
  const products = lines.map(productSummary);
  return {
    products,
    total: lines.length,
    units: lines.reduce((s, l) => s + l.qty, 0),
    withNutrition: products.filter((p) => p.status === "nutrition").length,
    needsChecking: products.filter((p) => p.status !== "nutrition").length,
  };
}

// ---- WhatsApp (customer-consented; opened for the customer to send) ----
export const PhoneZ = z.string().transform((s) => s.replace(/[\s-]/g, "")).pipe(z.string().regex(/^(\+91|91)?[6-9]\d{9}$/));
export const normalisePhone = (raw: string): string | null => {
  const r = PhoneZ.safeParse(raw);
  return r.success ? `91${r.data.slice(-10)}` : null;
};
export const maskPhone = (e164: string) => `+91 ${e164.slice(2, 4)}xxxxxx${e164.slice(-2)}`;

export function waLink(phoneE164: string, text: string): string {
  if (!/^91[6-9]\d{9}$/.test(phoneE164)) throw new Error("invalid phone");
  return `https://wa.me/${phoneE164}?text=${encodeURIComponent(text)}`;
}

/** Run lookups with bounded concurrency; checkout never waits on this. */
export async function runQueue<T>(items: T[], worker: (t: T) => Promise<void>, concurrency = 2): Promise<void> {
  let i = 0;
  const next = async (): Promise<void> => {
    while (i < items.length) await worker(items[i++]);
  };
  await Promise.all(Array.from({ length: Math.min(concurrency, items.length) }, next));
}

export const per100Decimal = (v: string | null) => (v === null ? null : new Decimal(v));
