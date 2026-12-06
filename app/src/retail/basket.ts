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

export interface StoreItem {
  barcode: string;
  /** The store's own shelf name (item master) — nutrition never comes from here. */
  name: string;
  category: string;
  /** SIMULATED price in paise. */
  pricePaise: number;
}

export type Lookup =
  | { k: "pending" }
  | { k: "nutrition"; product: ProductInfo; nutrients: NutrientRecord[]; missing: NutrientId[]; source: "open_food_facts" | "catalogue" | "sample"; ingredients?: string | null; byName?: boolean }
  | { k: "no_nutrition"; product: ProductInfo | null }
  | { k: "unidentified" }
  | { k: "failed"; reason: "rate_limited" | "service_unavailable" | "offline" | "unavailable" };

export interface Line {
  id: string;
  barcode: string;
  qty: number;
  item: StoreItem | null;
  /** Operator-entered price for items not in the item master, labelled "entered manually". */
  manualPricePaise: number | null;
  /** Operator-typed name for an item not in the item master, labelled "named by hand". */
  manualName?: string | null;
  lookup: Lookup;
}

export const BarcodeZ = z.string().regex(/^\d{8,14}$/);
/** Key of a line read from a bill photo (no barcode printed on the bill). */
export const BillKeyZ = z.string().regex(/^bill-\d{1,6}$/);
export const isBillLine = (l: Pick<Line, "barcode">) => BillKeyZ.safeParse(l.barcode).success;
export const QtyZ = z.number().int().min(1).max(99);

export function addLine(lines: Line[], barcode: string, master: StoreItem[], id: string): Line[] {
  const code = BarcodeZ.parse(barcode);
  const same = lines.find((l) => l.barcode === code);
  if (same) return lines.map((l) => (l === same ? { ...l, qty: Math.min(99, l.qty + 1) } : l));
  return [...lines, { id, barcode: code, qty: 1, item: master.find((m) => m.barcode === code) ?? null, manualPricePaise: null, lookup: { k: "pending" } }];
}
/** Lines confirmed from a bill photo: name and price as printed (labelled "from bill"), nutrition looked up by name. */
export function addBillLines(lines: Line[], items: { name: string; qty: number; pricePaise: number | null }[], nextSeq: () => number): Line[] {
  const added = items.map((it): Line => {
    const n = nextSeq();
    return {
      id: `l${n}`,
      barcode: `bill-${n}`,
      qty: QtyZ.parse(it.qty),
      item: null,
      manualName: z.string().trim().min(1).max(60).parse(it.name),
      manualPricePaise: it.pricePaise === null ? null : z.number().int().min(1).max(10_000_000).parse(it.pricePaise),
      lookup: { k: "pending" },
    };
  });
  return [...lines, ...added];
}
/** A bill line gets its real barcode (scanned at the counter): keeps the bill's name and price, looks the code up. */
export function linkBarcode(lines: Line[], id: string, barcode: string, master: StoreItem[]): Line[] {
  const code = BarcodeZ.parse(barcode);
  const line = lines.find((l) => l.id === id);
  if (!line) return lines;
  const same = lines.find((l) => l.barcode === code);
  if (same) return lines.filter((l) => l.id !== id).map((l) => (l === same ? { ...l, qty: Math.min(99, l.qty + line.qty) } : l));
  // The price printed on the bill is what the customer paid: the store's item master only fills in a missing price.
  return lines.map((l) => (l.id === id ? { ...l, barcode: code, item: l.manualPricePaise === null ? (master.find((m) => m.barcode === code) ?? null) : null, lookup: { k: "pending" } } : l));
}
export const setQty = (lines: Line[], id: string, qty: number) => lines.map((l) => (l.id === id ? { ...l, qty: QtyZ.parse(qty) } : l));
export const removeLine = (lines: Line[], id: string) => lines.filter((l) => l.id !== id);
export const setLookup = (lines: Line[], barcode: string, lookup: Lookup) => lines.map((l) => (l.barcode === barcode ? { ...l, lookup } : l));
export const setManualPrice = (lines: Line[], id: string, paise: number | null) =>
  lines.map((l) => (l.id === id ? { ...l, manualPricePaise: paise === null ? null : z.number().int().min(1).max(10_000_000).parse(paise) } : l));

export const setManualName = (lines: Line[], id: string, name: string) =>
  lines.map((l) => (l.id === id ? { ...l, manualName: z.string().trim().max(60).parse(name) || null } : l));

/** Rupees typed by the operator → integer paise; null unless it is a positive amount with at most 2 decimals. */
export function parseRupees(raw: string): number | null {
  const s = raw.trim();
  if (!/^\d{1,6}(\.\d{1,2})?$/.test(s)) return null;
  const paise = new Decimal(s).mul(100).toNumber();
  return paise >= 1 ? paise : null;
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

// ---- refresh mid-bill: the bill survives in this tab; the customer's number never does (S1) ----
const SavedLineZ = z.object({
  id: z.string().max(20),
  barcode: BarcodeZ.or(BillKeyZ),
  qty: QtyZ,
  item: z.object({ barcode: z.string(), name: z.string().max(80), category: z.string().max(40), pricePaise: z.number().int() }).nullable(),
  manualPricePaise: z.number().int().min(1).max(10_000_000).nullable(),
  manualName: z.string().max(60).nullable().optional(),
  lookup: z.object({ k: z.enum(["pending", "nutrition", "no_nutrition", "unidentified", "failed"]) }).passthrough(),
});
const SavedBillZ = z.object({ v: z.literal(1), billId: z.string().max(40), lines: z.array(SavedLineZ).max(200) });
/** Only the bill: lines, quantities, prices, lookups. No phone, consent or customer field exists in this shape. */
export const serializeBill = (billId: string, lines: Line[]) => JSON.stringify({ v: 1, billId, lines });
export function restoreBill(raw: string | null): { billId: string; lines: Line[] } | null {
  if (!raw) return null;
  try {
    const r = SavedBillZ.safeParse(JSON.parse(raw));
    if (!r.success) return null;
    // A lookup that was in flight when the page closed is asked again.
    const lines = r.data.lines.map((l) => (l.lookup.k === "pending" ? { ...l, lookup: { k: "pending" } } : l)) as Line[];
    return { billId: r.data.billId, lines };
  } catch {
    return null;
  }
}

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
  l.item ? { paise: l.item.pricePaise, origin: "item_master" } : l.manualPricePaise !== null ? { paise: l.manualPricePaise, origin: "manual" } : null;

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
    source: l.lookup.byName ? "catalogue_by_name" : l.lookup.source,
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

const NAME: Record<NutrientId, string> = {
  energy: "Energy", protein: "Protein", carbohydrate: "Carbohydrate", total_sugars: "Sugar", added_sugars: "Added sugar",
  total_fat: "Fat", saturated_fat: "Sat. fat", trans_fat: "Trans fat", sodium: "Sodium", salt: "Salt", fibre: "Fibre", cholesterol: "Cholesterol",
};

export function buildMessage(lines: Line[], opts: { includePrices: boolean; storeName: string; appUrl: string }): string {
  const s = basketSummary(lines);
  const out: string[] = [
    `Hello! Here is your RAHASYA grocery nutrition summary from ${opts.storeName} (simulated store demo).`,
    ``,
    `You bought ${s.total} product${s.total === 1 ? "" : "s"}. Nutrition information is available for ${s.withNutrition}; ${s.needsChecking} need checking on the packet.`,
    ``,
  ];
  s.products.forEach((p, i) => {
    const line = lines[i];
    const price = opts.includePrices && unitPrice(line) ? ` — ${rupees(unitPrice(line)!.paise * line.qty)}` : "";
    out.push(`${i + 1}. ${p.name}${p.qty > 1 ? ` ×${p.qty}` : ""}${price}`);
    if (p.status === "nutrition") {
      const vals = p.rows.filter((r) => r.per100).map((r) => `${NAME[r.nutrientId]} ${r.per100}`);
      out.push(`   Per 100 ${p.basisUnit ?? "g"}: ${vals.join(", ")}`);
      if (p.missing.length) out.push(`   Not available: ${p.missing.map((m) => NAME[m]).join(", ")}`);
      out.push(`   Source: ${p.source === "open_food_facts" ? "Open Food Facts community data — check the packet" : p.source === "sample" ? "sample data" : p.source === "catalogue_by_name" ? "RAHASYA catalogue, matched by the bill's item name — check the packet" : "RAHASYA catalogue"}`);
    } else {
      out.push(`   Nutrition information unavailable — please check the packet label.`);
    }
  });
  if (opts.includePrices) {
    const t = billTotal(lines);
    out.push(``, `Total: ${rupees(t.paise)}${t.partial ? " (partial — some prices unavailable)" : ""} (simulated prices)`);
  }
  out.push(``, `Values are per 100 g/ml as declared, not what anyone ate. Explore any product: ${opts.appUrl}`);
  return out.join("\n");
}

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
