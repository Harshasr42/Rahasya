// A bill's life: open → held ↔ open → paid → (edited as a copy) → paid again. Pure and tested; src/retail/useBill.ts
// keeps the state and the storage. A bill holds items, prices and how it was paid. No customer field exists here.
import { z } from "zod";
import { payable, readLines, type Line } from "./basket";
import { hasIdb, retailTx } from "./db";

export type PaidBy = "cash" | "upi";
export interface OpenBill {
  id: string;
  startedAt: string;
  held: boolean;
  lines: Line[];
  /** Set while a paid bill is being edited: the time it was first paid. The paid bill stands until this is paid again. */
  paidAt?: string;
}
export interface PaidBill {
  id: string;
  /** Local day it was first paid (YYYY-MM-DD). */
  day: string;
  paidAt: string;
  paidBy: PaidBy;
  lines: Line[];
  totalPaise: number;
  roundOffPaise: number;
  payablePaise: number;
  /** Set when the shop cancelled it: still listed, never counted. */
  cancelledAt?: string;
}
export const KEEP_DAYS = 30;

const two = (n: number) => String(n).padStart(2, "0");
export const dayOf = (d = new Date()) => `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`;
export const timeOf = (iso: string) => {
  const d = new Date(iso);
  return `${two(d.getHours())}:${two(d.getMinutes())}`;
};

export const newBill = (id: string, now = new Date()): OpenBill => ({ id, startedAt: now.toISOString(), held: false, lines: [] });

/** A barcode can be looked up again, so its nutrition is not kept; a match from a bill photo was the user's own answer. */
const slim = (l: Line): Line => (/^\d{8,14}$/.test(l.barcode) ? { ...l, lookup: { k: "pending" } } : l);

/** null while the bill is empty or an item has no price: a paid total is never partial. */
export function payBill(b: OpenBill, paidBy: PaidBy, now = new Date()): PaidBill | null {
  const { unpriced, ...sums } = payable(b.lines);
  if (!b.lines.length || unpriced) return null;
  const paidAt = b.paidAt ?? now.toISOString();
  return { id: b.id, day: dayOf(new Date(paidAt)), paidAt, paidBy, lines: b.lines.map(slim), ...sums };
}
export const reopenBill = (p: PaidBill, now = new Date()): OpenBill => ({ ...newBill(p.id, now), lines: p.lines, paidAt: p.paidAt });

export const cancelBill = (p: PaidBill, now = new Date()): PaidBill => ({ ...p, cancelledAt: now.toISOString() });

export interface DayTotals {
  count: number;
  cashPaise: number;
  upiPaise: number;
  totalPaise: number;
}
export function dayTotals(bills: PaidBill[], day: string): DayTotals {
  const t: DayTotals = { count: 0, cashPaise: 0, upiPaise: 0, totalPaise: 0 };
  for (const b of bills) {
    if (b.day !== day || b.cancelledAt) continue;
    t.count++;
    t[b.paidBy === "cash" ? "cashPaise" : "upiPaise"] += b.payablePaise;
    t.totalPaise += b.payablePaise;
  }
  return t;
}
export function expiredIds(bills: PaidBill[], now = new Date()): string[] {
  const oldest = dayOf(new Date(now.getFullYear(), now.getMonth(), now.getDate() - KEEP_DAYS));
  return bills.filter((b) => b.day < oldest).map((b) => b.id);
}
/** One row per bill: amounts and how it was paid. No item names, no customer field. */
export function billsCsv(bills: PaidBill[]): string {
  const rs = (p: number) => (p / 100).toFixed(2);
  const rows = bills.map((b) => [b.day, timeOf(b.paidAt), b.lines.length, rs(b.totalPaise), rs(b.roundOffPaise), rs(b.cancelledAt ? 0 : b.payablePaise), b.paidBy, b.cancelledAt ? "cancelled" : "paid"].join(","));
  return ["date,time,items,items_total,round_off,paid,paid_by,status", ...rows].join("\n") + "\n";
}

// ---- storage: everything read back is checked; a damaged bill is left out, never half-used ----
const Id = z.string().regex(/^b[a-z0-9]{1,39}$/);
const Iso = z.string().refine((s) => Number.isFinite(Date.parse(s)));
const OpenZ = z.object({ id: Id, startedAt: Iso, held: z.boolean(), paidAt: Iso.optional() });
const PaidZ = z.object({ id: Id, day: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), paidAt: Iso, paidBy: z.enum(["cash", "upi"]), totalPaise: z.number().int(), roundOffPaise: z.number().int(), payablePaise: z.number().int(), cancelledAt: Iso.optional() });
const withLines = <T>(z0: z.ZodType<T>, raw: unknown): (T & { lines: Line[] }) | null => {
  const r = z0.safeParse(raw);
  const lines = r.success ? readLines((raw as { lines?: unknown }).lines) : null;
  return r.success && lines ? { ...r.data, lines } : null;
};
export const readOpenBill = (raw: unknown): OpenBill | null => withLines(OpenZ, raw);
export const readPaidBill = (raw: unknown): PaidBill | null => withLines(PaidZ, raw);

export interface BillBackend {
  load(): Promise<{ open: OpenBill[]; paid: PaidBill[] }>;
  putOpen(b: OpenBill): Promise<void>;
  delOpen(id: string): Promise<void>;
  /** Both or neither: a bill is never paid and still open, or lost between the two. */
  pay(b: PaidBill): Promise<void>;
  delPaid(ids: string[]): Promise<void>;
}
export function idbBillBackend(db: string): BillBackend | null {
  if (!hasIdb()) return null;
  const all = async (store: "open" | "bills") => (await retailTx(db, [store], "readonly", (s) => s(store).getAll() as IDBRequest<unknown[]>)) ?? [];
  const keep = <T>(xs: unknown[], read: (x: unknown) => T | null) => xs.map(read).filter((x) => x !== null);
  return {
    load: async () => ({ open: keep(await all("open"), readOpenBill), paid: keep(await all("bills"), readPaidBill) }),
    putOpen: async (b) => void (await retailTx(db, ["open"], "readwrite", (s) => s("open").put(b))),
    delOpen: async (id) => void (await retailTx(db, ["open"], "readwrite", (s) => s("open").delete(id))),
    pay: async (b) =>
      void (await retailTx(db, ["open", "bills"], "readwrite", (s) => {
        s("open").delete(b.id);
        return s("bills").put(b);
      })),
    delPaid: async (ids) =>
      void (await retailTx(db, ["bills"], "readwrite", (s) => {
        ids.forEach((id) => s("bills").delete(id));
        return null;
      })),
  };
}
