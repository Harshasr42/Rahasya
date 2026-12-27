// Retail Connect Phase 2: the counter's money, weights, bills, storage and scanning rules.
import { describe, expect, it } from "vitest";
import fc from "fast-check";
import { dropRepeat, REPEAT_GAP_MS } from "@/lib/barcodeReader";
import { addLine, billTotal, looseLine, parseRupees, parseWeight, payable, PRICE_MAX, repriceLine, setManualPrice, setQty, unitPrice, type Line, type StoreItem } from "./basket";
import { billsCsv, dayOf, dayTotals, expiredIds, newBill, payBill, readOpenBill, readPaidBill, reopenBill } from "./bills";
import { upgradeStores } from "./db";
import { CACHE_MAX, createItemCache, memoryItemBackend } from "./itemCache";
import { purchase, purchaseText } from "./billView";
import { createWedge } from "./wedge";

const PACK: StoreItem = { barcode: "8901063139374", name: "Bourbon", category: "Biscuits", pricePaise: 1050 };
const RICE: StoreItem = { barcode: "loose-rice", name: "Rice", category: "Loose", pricePaise: 4800, per: "kg" };
const OIL: StoreItem = { barcode: "loose-oil", name: "Oil", category: "Loose", pricePaise: 18000, per: "L" };
const EGG: StoreItem = { barcode: "loose-egg", name: "Egg", category: "Loose", pricePaise: 700, per: "pc" };
const pack = (paise = 1050, id = "p") => addLine([], PACK.barcode, [{ ...PACK, pricePaise: paise }], id)[0];
const paiseOf = (l: Line) => billTotal([l]).paise;

describe("loose items", () => {
  it("a weight costs rate × weight, to the paisa, half up", () => {
    const l = looseLine("a", RICE, { amount: "250" })!;
    expect(paiseOf(l)).toBe(1200);
    expect(purchaseText(purchase(l))).toBe("250 g bought");
    expect(paiseOf(looseLine("a", { ...RICE, pricePaise: 4999 }, { amount: "150" })!)).toBe(750); // 749.85
    expect(purchaseText(purchase(looseLine("a", OIL, { amount: "500" })!))).toBe("500 ml bought");
  });
  it("₹20 worth charges exactly ₹20 and never gives less than was paid for", () => {
    const l = looseLine("a", RICE, { worthPaise: 2000 })!;
    expect(paiseOf(l)).toBe(2000);
    expect(l.bill?.soldWeight).toEqual({ amount: "417", unit: "g" });
    fc.assert(
      fc.property(fc.integer({ min: 100, max: 500_000 }), fc.integer({ min: 100, max: 100_000 }), (rate, worth) => {
        const x = looseLine("a", { ...RICE, pricePaise: rate }, { worthPaise: worth });
        if (!x) return;
        const g = Number(x.bill!.soldWeight!.amount);
        expect(paiseOf(x)).toBe(worth);
        expect(g * rate).toBeGreaterThanOrEqual(worth * 1000);
        expect((g - 1) * rate).toBeLessThan(worth * 1000);
      }),
    );
  });
  it("by the piece: price × count", () => {
    expect(paiseOf(looseLine("a", EGG, { qty: 6 })!)).toBe(4200);
  });
  it("refuses nothing, too little and too much instead of throwing", () => {
    expect(looseLine("a", RICE, { amount: "0" })).toBeNull();
    expect(looseLine("a", RICE, { amount: "100001" })).toBeNull();
    expect(looseLine("a", { ...RICE, pricePaise: PRICE_MAX }, { amount: "2000" })).toBeNull();
    expect(looseLine("a", { ...RICE, pricePaise: 100 }, { worthPaise: 100_000 })).toBeNull(); // 1,000 kg
  });
  it("typed weights in g or kg", () => {
    expect(parseWeight("750", false)).toBe("750");
    expect(parseWeight("1.25", true)).toBe("1250");
    for (const bad of ["", "0", "-1", "1.2.3", "abc", "101"]) expect(parseWeight(bad, true)).toBeNull();
  });
});

describe("prices", () => {
  it("a bill-only price beats the saved one", () => {
    const [l] = setManualPrice([pack()], "p", 900);
    expect(unitPrice(l)).toEqual({ paise: 900, origin: "manual" });
  });
  it("a new rate keeps the weight and reworks the amount", () => {
    const l = repriceLine(looseLine("a", RICE, { worthPaise: 2000 })!, 5000)!;
    expect([l.bill?.soldWeight?.amount, paiseOf(l)]).toEqual(["417", 2085]);
  });
  it("a price above the maximum is refused when typed, never thrown later", () => {
    expect(parseRupees("100000")).toBe(PRICE_MAX);
    expect(parseRupees("100000.01")).toBeNull();
    expect(parseRupees("999999")).toBeNull();
  });
});

describe("round-off", () => {
  it("nearest rupee when something loose is on the bill", () => {
    const loose = (p: number) => looseLine("a", RICE, { worthPaise: p })!;
    expect(payable([loose(15235)])).toEqual({ totalPaise: 15235, roundOffPaise: -35, payablePaise: 15200, unpriced: 0 });
    expect(payable([loose(15250)])).toMatchObject({ roundOffPaise: 50, payablePaise: 15300 });
    expect(payable([loose(15200)])).toMatchObject({ roundOffPaise: 0, payablePaise: 15200 });
  });
  it("a bill of packets alone never goes above their prices", () => {
    expect(payable([pack(1050)])).toMatchObject({ roundOffPaise: -50, payablePaise: 1000 });
    expect(payable([pack(1099)]).payablePaise).toBe(1000);
  });
  it("never rounds a small bill down to nothing", () => {
    expect(payable([pack(50)])).toMatchObject({ roundOffPaise: 0, payablePaise: 50 });
  });
});

const T0 = new Date(2026, 11, 27, 10, 0);
const bill = (lines: Line[], id = "b1") => ({ ...newBill(id, T0), lines });

describe("bills", () => {
  it("is not paid while empty or while an item has no price", () => {
    expect(payBill(bill([]), "cash", T0)).toBeNull();
    expect(payBill(bill(addLine([], "8901234567890", [], "x")), "cash", T0)).toBeNull();
  });
  it("a held bill survives a round trip; tampered data is refused; nothing about the customer exists", () => {
    const b = { ...bill([pack(), looseLine("r", RICE, { amount: "250" })!, looseLine("e", EGG, { qty: 6 })!]), held: true };
    const raw = JSON.parse(JSON.stringify(b));
    expect(readOpenBill(raw)).toEqual(b);
    expect(JSON.stringify(raw)).not.toMatch(/phone|consent|\+91|wa\.me/i);
    expect(readOpenBill({ ...raw, lines: [{ barcode: "<script>" }] })).toBeNull();
    expect(readOpenBill("x")).toBeNull();
  });
  it("the paid copy keeps items and amounts, not nutrition; reopening asks again", () => {
    const l: Line = { ...pack(), lookup: { k: "no_nutrition", product: null } };
    const p = payBill(bill([l]), "upi", T0)!;
    expect(p.lines[0].lookup).toEqual({ k: "pending" });
    expect(readPaidBill(JSON.parse(JSON.stringify(p)))).toEqual(p);
    const open = reopenBill(p, T0);
    expect(open).toMatchObject({ id: "b1", held: false, paidAt: p.paidAt });
  });
  it("paying an edited bill keeps its id and its time", () => {
    const p = payBill(bill([pack()]), "cash", T0)!;
    const later = new Date(2026, 11, 27, 18, 0);
    const again = payBill({ ...reopenBill(p, later), lines: setQty(p.lines, "p", 2) }, "upi", later)!;
    expect(again).toMatchObject({ id: p.id, paidAt: p.paidAt, day: p.day, paidBy: "upi", totalPaise: 2100 });
  });
  it("the day's total is the sum of its bills, split by how they were paid", () => {
    fc.assert(
      fc.property(fc.array(fc.record({ p: fc.integer({ min: 1, max: 500_000 }), upi: fc.boolean(), other: fc.boolean() }), { maxLength: 40 }), (xs) => {
        const bills = xs.map((x, i) => payBill(bill([pack(x.p)], `b${i}`), x.upi ? "upi" : "cash", x.other ? new Date(2026, 11, 26, 9) : T0)!);
        const mine = bills.filter((b) => b.day === "2026-12-27");
        const t = dayTotals(bills, "2026-12-27");
        expect(t.count).toBe(mine.length);
        expect(t.cashPaise + t.upiPaise).toBe(t.totalPaise);
        expect(t.totalPaise).toBe(mine.reduce((s, b) => s + b.payablePaise, 0));
      }),
    );
  });
  it("days are local: a minute before and after midnight are two days", () => {
    expect([dayOf(new Date(2026, 11, 27, 23, 59)), dayOf(new Date(2026, 11, 28, 0, 1))]).toEqual(["2026-12-27", "2026-12-28"]);
  });
  it("bills older than 30 days are dropped", () => {
    const at = (d: Date, id: string) => payBill(bill([pack()], id), "cash", d)!;
    const bills = [at(new Date(2026, 10, 26, 12), "old"), at(new Date(2026, 10, 27, 12), "edge"), at(T0, "new")];
    expect(expiredIds(bills, T0)).toEqual(["old"]);
  });
  it("CSV: one row per bill, rupees that add up", () => {
    const csv = billsCsv([payBill(bill([pack(1050)]), "cash", T0)!]);
    expect(csv).toBe("date,time,items,items_total,round_off,paid,paid_by,status\n2026-12-27,10:00,1,10.50,-0.50,10.00,cash,paid\n");
  });
});

describe("storage", () => {
  const fake = (existing: string[]) => {
    const made: string[] = [];
    return { made, db: { objectStoreNames: { contains: (n: string) => existing.includes(n) }, createObjectStore: (n: string) => made.push(n) } as unknown as IDBDatabase };
  };
  it("upgrading keeps the saved prices and adds the bill stores", () => {
    const old = fake(["items"]);
    upgradeStores(old.db);
    expect(old.made.sort()).toEqual(["bills", "open"]);
    const fresh = fake([]);
    upgradeStores(fresh.db);
    expect(fresh.made.sort()).toEqual(["bills", "items", "open"]);
  });
  it("5,000 items survive a reload, and an evicted one leaves the disk too", async () => {
    expect(CACHE_MAX).toBe(5000);
    const disk = memoryItemBackend();
    const c = createItemCache(disk);
    for (let i = 0; i <= CACHE_MAX; i++) await c.remember({ ...PACK, barcode: String(8900000000000 + i) });
    const again = createItemCache(disk);
    await again.load();
    expect(again.all()).toHaveLength(CACHE_MAX);
    expect(again.get("8900000000000")).toBeUndefined();
    expect(again.get(String(8900000000000 + CACHE_MAX))).toBeDefined();
  });
  it("loose items are kept with their unit and can be removed; a price saved while loading wins", async () => {
    const disk = memoryItemBackend();
    await createItemCache(disk).remember(RICE);
    const c = createItemCache(disk);
    const loading = c.load();
    await c.remember({ ...RICE, pricePaise: 5000 });
    await loading;
    expect(c.get("loose-rice")).toEqual({ ...RICE, pricePaise: 5000 });
    await c.forget("loose-rice");
    const again = createItemCache(disk);
    await again.load();
    expect(again.all()).toEqual([]);
    expect(await c.remember({ ...RICE, per: undefined })).toEqual({ ok: false, reason: "invalid" });
  });
});

describe("continuous camera", () => {
  const hit = [{ text: PACK.barcode, format: "ean_13" }];
  it("a packet held in view counts once; it counts again after leaving the view", () => {
    let last = { code: PACK.barcode, at: 0 } as { code: string; at: number } | null;
    for (let t = 250; t <= 10_000; t += 250) {
      const r = dropRepeat(last, hit, t);
      expect(r.hits).toEqual([]);
      last = r.last;
    }
    expect(dropRepeat(last, hit, 10_000 + REPEAT_GAP_MS + 1).hits).toEqual(hit);
  });
  it("another packet is not held back", () => {
    const other = [{ text: "8901234567890", format: "ean_13" }];
    expect(dropRepeat({ code: PACK.barcode, at: 0 }, other, 100).hits).toEqual(other);
  });
});

describe("barcode gun", () => {
  const type = (w: ReturnType<typeof createWedge>, keys: string[], gap: number, field: { value: string } | null) => {
    let t = 1000;
    return keys.map((k) => {
      const r = w(k, (t += gap), field ? field.value : null);
      if (field && /^\d$/.test(k)) field.value += k;
      return r;
    }).at(-1)!;
  };
  it("a scan into a price box is the item, and the box gets its text back", () => {
    const field = { value: "12" };
    expect(type(createWedge(), [...PACK.barcode, "Enter"], 10, field)).toEqual({ code: PACK.barcode, restore: "12" });
  });
  it("a price typed by hand is left alone", () => {
    expect(type(createWedge(), [..."25", "Enter"], 120, { value: "" })).toEqual({ code: null, restore: null });
  });
});
