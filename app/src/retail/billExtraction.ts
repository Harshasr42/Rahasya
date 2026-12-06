// Bill photo → item list. Pure and tested. The AI only transcribes what is printed; every number is re-parsed here,
// and the arithmetic (qty × price = amount, sum = total) is CHECKED, never silently corrected. Mismatches are shown
// to the operator, who confirms each line before it joins the bill.
import Decimal from "decimal.js";
import { z } from "zod";

export type Check = "ok" | "mismatch" | "unchecked";
export interface BillItem {
  name: string;
  qty: number;
  /** Paise per unit (for loose/weighed items printed as e.g. 0.5 kg, the whole line's amount with qty 1). */
  unitPricePaise: number | null;
  amountPaise: number | null;
  check: Check;
}
export interface BillExtraction {
  items: BillItem[];
  totalPaise: number | null;
  totalCheck: Check;
}

const RawZ = z.object({
  items: z
    .array(z.object({ name: z.string().nullable().optional(), qty: z.string().nullable().optional(), unit_price: z.string().nullable().optional(), amount: z.string().nullable().optional() }))
    .max(100),
  total: z.string().nullable().optional(),
});

const num = (s: string | null | undefined): Decimal | null => {
  const c = (s ?? "").replace(/[₹,\s]/g, "").replace(/^rs\.?/i, "");
  return /^\d{1,7}(\.\d{1,3})?$/.test(c) ? new Decimal(c) : null;
};
const paise = (d: Decimal | null) => (d && d.gt(0) && d.mul(100).isInteger() ? d.mul(100).toNumber() : null);
export const cleanItemName = (s: string) => s.replace(/[\u0000-\u001f<>]/g, "").replace(/\s+/g, " ").trim().slice(0, 60);

export function validateBillExtraction(raw: unknown): BillExtraction | null {
  const r = RawZ.safeParse(raw);
  if (!r.success) return null;
  const items: BillItem[] = [];
  for (const it of r.data.items) {
    const name = cleanItemName(it.name ?? "");
    if (!name) continue;
    const q = num(it.qty);
    const unit = paise(num(it.unit_price));
    const amount = paise(num(it.amount));
    if (q && q.isInteger() && q.gte(1) && q.lte(99)) {
      const qty = q.toNumber();
      const check: Check = unit !== null && amount !== null ? (unit * qty === amount ? "ok" : "mismatch") : "unchecked";
      items.push({ name, qty, unitPricePaise: unit ?? (amount !== null && qty === 1 ? amount : null), amountPaise: amount, check });
    } else {
      // Weighed / fractional / missing quantity: one line priced at its printed amount.
      items.push({ name, qty: 1, unitPricePaise: amount ?? unit, amountPaise: amount, check: amount !== null ? "ok" : "unchecked" });
    }
  }
  const totalPaise = paise(num(r.data.total));
  const amounts = items.map((i) => i.amountPaise);
  const totalCheck: Check =
    totalPaise !== null && items.length && amounts.every((a) => a !== null) ? (amounts.reduce((s, a) => s! + a!, 0) === totalPaise ? "ok" : "mismatch") : "unchecked";
  return { items, totalPaise, totalCheck };
}
