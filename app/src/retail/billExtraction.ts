// Bill photo → item list. Pure and tested. The AI only transcribes what is printed; every number is re-parsed here,
// and the arithmetic is CHECKED, never silently corrected. Mismatches are shown to the operator, who confirms each
// line before it joins the bill.
// - Packaged line: qty (units bought, 1–99) × rate = amount.
// - Weighed line ("0.5 kg" in the qty column): qty = 1 plus soldWeight; soldWeight × rate = amount, with the rate per
//   kg / per litre unless the bill prints another rate unit. A rate unit we can't establish, or a weight sold at a
//   volume rate, leaves the line unchecked (never guessed).
// - pack_text is the size of ONE unit, only if printed. suggested_name is the model's reading of an abbreviation: it is
//   shown as a suggestion only, never as a product fact.
import Decimal from "decimal.js";
import { z } from "zod";
import { parsePack } from "@/products/normalise";

export type Check = "ok" | "mismatch" | "unchecked";
export interface SoldWeight {
  /** Decimal string in g or ml (parsePack's canonical units). */
  amount: string;
  unit: "g" | "ml";
}
export interface BillItem {
  name: string;
  suggestedName: string | null;
  packText: string | null;
  qty: number;
  soldWeight: SoldWeight | null;
  /** Paise per unit. A weighed line (qty 1) carries the line's printed amount here. */
  unitPricePaise: number | null;
  /** Weighed lines only: the printed rate (per rate unit), in paise. */
  ratePaise: number | null;
  amountPaise: number | null;
  check: Check;
  isFood: boolean | null;
}
export interface BillExtraction {
  items: BillItem[];
  totalPaise: number | null;
  totalCheck: Check;
}

const s = z.string().nullable().optional();
const RawZ = z.object({
  items: z
    .array(z.object({ name: s, suggested_name: s, pack_text: s, qty: s, unit_price: s, rate_unit: s, amount: s, is_food: z.boolean().nullable().optional() }))
    .max(100),
  total: s,
});

const num = (v: string | null | undefined): Decimal | null => {
  const c = (v ?? "").replace(/[₹,\s]/g, "").replace(/^rs\.?/i, "");
  return /^\d{1,7}(\.\d{1,3})?$/.test(c) ? new Decimal(c) : null;
};
const paise = (d: Decimal | null) => (d && d.gt(0) && d.mul(100).isInteger() ? d.mul(100).toNumber() : null);
export const cleanItemName = (v: string) => v.replace(/[\u0000-\u001f<>]/g, "").replace(/\s+/g, " ").trim().slice(0, 60);

/** "/kg", "per 100g", "Rs/L", "kg" → the rate's basis in g or ml; null when it can't be established. */
export function rateBasis(raw: string | null | undefined): { qty: Decimal; unit: "g" | "ml" } | null {
  const t = (raw ?? "").toLowerCase().replace(/rs\.?|₹|per|\//g, " ").trim();
  if (!t) return null;
  const p = parsePack(/^\d/.test(t) ? t : `1 ${t}`);
  return p.qty && p.unit && !p.count ? { qty: new Decimal(p.qty), unit: p.unit } : null;
}

/** soldWeight × rate (per rate basis) = amount, to the paisa. Unchecked when the rate's unit can't be established. */
export function weighedCheck(sold: SoldWeight, ratePaise: number | null, rateUnit: string | null | undefined, amountPaise: number | null): Check {
  if (ratePaise === null || amountPaise === null) return "unchecked";
  const basis = rateUnit ? rateBasis(rateUnit) : { qty: new Decimal(1000), unit: sold.unit }; // default: per kg / per litre
  if (!basis || basis.unit !== sold.unit) return "unchecked";
  const expected = new Decimal(sold.amount).div(basis.qty).mul(ratePaise).toDecimalPlaces(0, Decimal.ROUND_HALF_UP);
  return expected.eq(amountPaise) ? "ok" : "mismatch";
}

const optName = (v: string | null | undefined, name: string) => {
  const c = cleanItemName(v ?? "");
  return c && c !== name ? c : null;
};

export function validateBillExtraction(raw: unknown): BillExtraction | null {
  const r = RawZ.safeParse(raw);
  if (!r.success) return null;
  const items: BillItem[] = [];
  for (const it of r.data.items) {
    const name = cleanItemName(it.name ?? "");
    if (!name) continue;
    const packText = (() => {
      const c = cleanItemName(it.pack_text ?? "");
      return c && parsePack(c).qty ? c : null; // only a usable printed pack size
    })();
    const base = { name, suggestedName: optName(it.suggested_name, name), packText, isFood: it.is_food ?? null };
    const q = num(it.qty);
    const unit = paise(num(it.unit_price));
    const amount = paise(num(it.amount));
    const weighed = q ? null : parsePack(cleanItemName(it.qty ?? ""));
    if (q && q.isInteger() && q.gte(1) && q.lte(99)) {
      const qty = q.toNumber();
      const check: Check = unit !== null && amount !== null ? (unit * qty === amount ? "ok" : "mismatch") : "unchecked";
      items.push({ ...base, qty, soldWeight: null, unitPricePaise: unit ?? (amount !== null && qty === 1 ? amount : null), ratePaise: null, amountPaise: amount, check });
    } else if (weighed?.qty && weighed.unit && !weighed.count) {
      const soldWeight = { amount: weighed.qty, unit: weighed.unit };
      items.push({ ...base, qty: 1, soldWeight, unitPricePaise: amount, ratePaise: unit, amountPaise: amount, check: weighedCheck(soldWeight, unit, it.rate_unit, amount) });
    } else {
      // Fractional quantity with no printed unit, or no usable quantity: one line at its printed amount, not checked.
      items.push({ ...base, qty: 1, soldWeight: null, unitPricePaise: amount ?? unit, ratePaise: null, amountPaise: amount, check: "unchecked" });
    }
  }
  const totalPaise = paise(num(r.data.total));
  const amounts = items.map((i) => i.amountPaise);
  const totalCheck: Check =
    totalPaise !== null && items.length && amounts.every((a) => a !== null) ? (amounts.reduce((sum, a) => sum! + a!, 0) === totalPaise ? "ok" : "mismatch") : "unchecked";
  return { items, totalPaise, totalCheck };
}
