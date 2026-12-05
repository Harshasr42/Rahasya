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
  | { k: "nutrition"; product: ProductInfo; nutrients: NutrientRecord[]; missing: NutrientId[]; source: "open_food_facts" | "catalogue" | "sample" }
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
  lookup: Lookup;
}

export const BarcodeZ = z.string().regex(/^\d{8,14}$/);
export const QtyZ = z.number().int().min(1).max(99);

export function addLine(lines: Line[], barcode: string, master: StoreItem[], id: string): Line[] {
  const code = BarcodeZ.parse(barcode);
  const same = lines.find((l) => l.barcode === code);
  if (same) return lines.map((l) => (l === same ? { ...l, qty: Math.min(99, l.qty + 1) } : l));
  return [...lines, { id, barcode: code, qty: 1, item: master.find((m) => m.barcode === code) ?? null, manualPricePaise: null, lookup: { k: "pending" } }];
}
export const setQty = (lines: Line[], id: string, qty: number) => lines.map((l) => (l.id === id ? { ...l, qty: QtyZ.parse(qty) } : l));
export const removeLine = (lines: Line[], id: string) => lines.filter((l) => l.id !== id);
export const setLookup = (lines: Line[], barcode: string, lookup: Lookup) => lines.map((l) => (l.barcode === barcode ? { ...l, lookup } : l));
export const setManualPrice = (lines: Line[], id: string, paise: number | null) =>
  lines.map((l) => (l.id === id ? { ...l, manualPricePaise: paise === null ? null : z.number().int().min(1).max(10_000_000).parse(paise) } : l));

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
  const name = l.lookup.k === "nutrition" ? displayName(l.lookup.product.brand, l.lookup.product.name) || l.item?.name || l.barcode : (l.item?.name ?? `Item ${l.barcode}`);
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
      out.push(`   Source: ${p.source === "open_food_facts" ? "Open Food Facts community data — check the packet" : p.source === "sample" ? "sample data" : "RAHASYA catalogue"}`);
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
