// Bill photo → lines. Shapes use the real Happy Home Supermarket invoice lines (Dark Fantasy Choco ₹35, Sandwich
// Cheese ₹265, total ₹300); the AI output is replayed, never called.
import { describe, expect, it } from "vitest";
import { validateBillExtraction } from "./billExtraction";
import { matchByName, searchWord } from "./nameMatch";
import { buildMessage } from "./billView";
import { addBillLines, billTotal, isBillLine, linkBarcode, restoreBill, serializeBill, type Line } from "./basket";
import { SAMPLE_CATALOGUE } from "@/fixtures";

const happyHome = { items: [{ name: "DARK FANTASY CHOCO", qty: "1.00", unit_price: "35.00", amount: "35.00" }, { name: "SANDWICH CHEESE", qty: "1.00", unit_price: "265.00", amount: "265.00" }], total: "300.00" };

describe("validateBillExtraction", () => {
  it("parses the real bill: names as printed, integer paise, arithmetic and total check out", () => {
    const r = validateBillExtraction(happyHome)!;
    const extra = { suggestedName: null, packText: null, soldWeight: null, ratePaise: null, isFood: null };
    expect(r.items).toEqual([
      { name: "DARK FANTASY CHOCO", qty: 1, unitPricePaise: 3500, amountPaise: 3500, check: "ok", ...extra },
      { name: "SANDWICH CHEESE", qty: 1, unitPricePaise: 26500, amountPaise: 26500, check: "ok", ...extra },
    ]);
    expect([r.totalPaise, r.totalCheck]).toEqual([30000, "ok"]);
  });
  it("flags (never fixes) a line whose qty × price ≠ amount, and a total that doesn't add up", () => {
    const r = validateBillExtraction({ items: [{ name: "A", qty: "2", unit_price: "10", amount: "25" }], total: "30" })!;
    expect(r.items[0]).toMatchObject({ qty: 2, unitPricePaise: 1000, amountPaise: 2500, check: "mismatch" });
    expect(r.totalCheck).toBe("mismatch");
  });
  it("a quantity with no unit becomes one line at the printed amount, NOT checked (its unit is unknown); junk is dropped; bad shapes rejected", () => {
    const r = validateBillExtraction({ items: [{ name: "TOMATO", qty: "0.550", unit_price: "40", amount: "22.00" }, { name: "  ", qty: "1" }, { name: "X<script>", qty: "abc", amount: "₹1,200.50" }] })!;
    expect(r.items).toMatchObject([
      { name: "TOMATO", qty: 1, soldWeight: null, unitPricePaise: 2200, amountPaise: 2200, check: "unchecked" },
      { name: "Xscript", qty: 1, soldWeight: null, unitPricePaise: 120050, amountPaise: 120050, check: "unchecked" },
    ]);
    expect(validateBillExtraction({ nope: 1 })).toBeNull();
    expect(validateBillExtraction({ items: [{ name: "A", qty: "NaN", amount: "-5" }] })!.items[0]).toMatchObject({ unitPricePaise: null, check: "unchecked" });
  });
});

describe("matchByName (strict, one product or none)", () => {
  it("never guesses: the real bill's abbreviated names match nothing in the sample catalogue", () => {
    expect(matchByName("DARK FANTASY CHOCO", SAMPLE_CATALOGUE)).toBeNull();
    expect(matchByName("SANDWICH CHEESE", SAMPLE_CATALOGUE)).toBeNull();
  });
  it("matches only when every word is present in exactly one product", () => {
    expect(matchByName("sample oat biscuit", SAMPLE_CATALOGUE)?.name).toBe("Sample oat biscuit (fixture)");
    expect(matchByName("sample biscuit", SAMPLE_CATALOGUE)).toBeNull(); // two products fit → ambiguous → none
    expect(matchByName("biscuit", SAMPLE_CATALOGUE)).toBeNull(); // one word is never enough
    expect(searchWord("DARK FANTASY CHOCO")).toBe("fantasy");
  });
});

describe("bill lines in the basket", () => {
  let n = 0;
  const next = () => ++n;
  it("adds confirmed lines with the bill's name and price; total = ₹300; survives a refresh", () => {
    const lines = addBillLines([], [{ name: "DARK FANTASY CHOCO", qty: 1, pricePaise: 3500 }, { name: "SANDWICH CHEESE", qty: 1, pricePaise: 26500 }], next);
    expect(lines.every(isBillLine)).toBe(true);
    expect(billTotal(lines)).toEqual({ paise: 30000, partial: false, unpriced: 0 });
    expect(restoreBill(serializeBill("b1", lines))?.lines).toHaveLength(2);
    const msg = buildMessage(lines.map((l) => ({ ...l, lookup: { k: "unidentified" } })) as Line[], { includePrices: true, storeName: "S", appUrl: "u" });
    expect(msg).toContain("Check these on the packet:\n- DARK FANTASY CHOCO — ₹35.00");
    expect(msg).toContain("Total: ₹300.00");
    expect(msg).not.toMatch(/bill-\d|undefined|NaN/);
  });
  it("linking a real barcode keeps the bill's name and price and re-queues the lookup", () => {
    const [l] = addBillLines([], [{ name: "SANDWICH CHEESE", qty: 1, pricePaise: 26500 }], next);
    const [m] = linkBarcode([l], l.id, "8901063139374", []);
    expect(m).toMatchObject({ barcode: "8901063139374", manualName: "SANDWICH CHEESE", manualPricePaise: 26500, lookup: { k: "pending" } });
    expect(() => linkBarcode([l], l.id, "12ab", [])).toThrow();
    const master = [{ barcode: "8901063139374", name: "Shelf name", category: "x", pricePaise: 1000 }];
    expect(linkBarcode([l], l.id, "8901063139374", master)[0].item).toBeNull(); // the bill's ₹265 is kept, not the shelf price
  });
});

describe("R1: new fields, quantity vs pack vs weighed lines", () => {
  const one = (it: Record<string, unknown>) => validateBillExtraction({ items: [it] })!.items[0];
  it("keeps the printed name, the reader's suggestion apart, and a printed pack only when it parses", () => {
    expect(one({ name: "BRIT MARIE GOLD", suggested_name: "Britannia Marie Gold", pack_text: "250G", qty: "2", unit_price: "30", amount: "60", is_food: true })).toEqual({
      name: "BRIT MARIE GOLD", suggestedName: "Britannia Marie Gold", packText: "250G", qty: 2, soldWeight: null, unitPricePaise: 3000, ratePaise: null, amountPaise: 6000, check: "ok", isFood: true,
    });
    expect(one({ name: "X", pack_text: "big pack", suggested_name: "X", qty: "1" })).toMatchObject({ packText: null, suggestedName: null });
    expect(one({ name: "X", pack_text: "<b>1kg", qty: "1" }).packText).toBeNull(); // junk around a size is not a printed pack
    expect(one({ name: "SOAP", qty: "1", is_food: false }).isFood).toBe(false);
  });
  it("a weighed line is qty 1 plus the sold weight; soldWeight × rate = amount (per kg unless printed otherwise)", () => {
    expect(one({ name: "TOMATO", qty: "0.5 kg", unit_price: "200", amount: "100" })).toMatchObject({ qty: 1, soldWeight: { amount: "500", unit: "g" }, ratePaise: 20000, unitPricePaise: 10000, check: "ok" });
    expect(one({ name: "TOMATO", qty: "500 g", unit_price: "200", amount: "100" })).toMatchObject({ soldWeight: { amount: "500", unit: "g" }, check: "ok" });
    expect(one({ name: "TOMATO", qty: "0.5 kg", unit_price: "200", amount: "120" }).check).toBe("mismatch");
    expect(one({ name: "CASHEW", qty: "250 g", unit_price: "90", rate_unit: "/100g", amount: "225" }).check).toBe("ok");
    expect(one({ name: "MILK", qty: "500 ml", unit_price: "60", amount: "30" }).check).toBe("ok"); // per litre
    expect(one({ name: "OIL", qty: "500 g", unit_price: "200", rate_unit: "/L", amount: "100" }).check).toBe("unchecked"); // weight at a volume rate
    expect(one({ name: "TOMATO", qty: "0.5 kg", unit_price: "200", rate_unit: "per bunch", amount: "100" }).check).toBe("unchecked");
  });
  it("a weighed line keeps qty 1 in the basket: pack, quantity and sold weight never mix", () => {
    const [l] = addBillLines([], [{ name: "TOMATO", qty: 1, pricePaise: 10000, soldWeight: { amount: "500", unit: "g" }, packText: null, suggestedName: null, isFood: true }], () => 1);
    expect(l).toMatchObject({ qty: 1, bill: { soldWeight: { amount: "500", unit: "g" } }, identityConfirmedBy: null });
    expect(restoreBill(serializeBill("b", [l]))?.lines[0].bill?.soldWeight).toEqual({ amount: "500", unit: "g" });
  });
});
