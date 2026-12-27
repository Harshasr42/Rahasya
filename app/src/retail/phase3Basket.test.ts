// Retail Connect Phase 3: the QR's content, what the customer is told, and cancelling a paid bill.
import { describe, expect, it } from "vitest";
import { familyCheck } from "@/family/basketFit";
import type { Current } from "@/lib/productView";
import { allergenAlerts, dietAlert } from "@/nutrition/labelIntel";
import { rec } from "@/nutrition/testkit";
import { basketMessage } from "@/share/basketMessage";
import { addLine, looseLine, setQty, type Line, type StoreItem } from "./basket";
import { CODE_MAX, decodeBasket, encodeBasket } from "./basketCode";
import { basketItems, checkItems, cardItems, type Answer } from "./basketItems";
import { billsCsv, cancelBill, dayTotals, newBill, payBill, readPaidBill } from "./bills";

const RICE: StoreItem = { barcode: "loose-rice", name: "Rice", category: "Loose", pricePaise: 4800, per: "kg" };
const packet = (code = "8901063139374", n = 1): Line => setQty(addLine([], code, [{ barcode: code, name: "Shop name", category: "x", pricePaise: 99900 }], "p"), "p", n)[0];
const loose = (name: string, sale: Parameters<typeof looseLine>[2] = { amount: "250" }) => looseLine("a", { ...RICE, name }, sale)!;
const code = (lines: Line[]) => {
  const r = encodeBasket(lines);
  if (!r.ok) throw new Error(r.reason);
  return r.code;
};
const read = (hash: string) => {
  const r = decodeBasket(hash);
  if (r.k !== "ok") throw new Error(r.k);
  return r.items;
};

describe("QR content", () => {
  it("round trip: packets, weights, pieces, store codes, any script", () => {
    const lines = [packet("8901063139374", 12), packet("2001000000050"), loose("ಅಕ್ಕಿ (ಸೋನಾ) 100%"), loose("Oil-A.b~c*d_e", { qty: 6 })];
    expect(read(`#${code(lines)}`)).toEqual([
      { code: "8901063139374", name: null, loose: false, qty: 12, weight: null },
      { code: null, name: "Shop name", loose: false, qty: 1, weight: null },
      { code: null, name: "ಅಕ್ಕಿ (ಸೋನಾ) 100%", loose: true, qty: 1, weight: { amount: "250", unit: "g" } },
      { code: null, name: "Oil-A.b~c*d_e", loose: true, qty: 6, weight: null },
    ]);
    expect(code(lines)).toMatch(/^[\w.%!'()-]+$/); // survives a chat app: no * or ~ formatting marks
  });
  it("has no price, shop or barcode-item name in it", () => {
    expect(code([packet()])).toBe("1.1.8901063139374");
  });
  it("broken, cut or tampered codes are refused whole, never read in part", () => {
    const good = code([packet(), loose("Rice")]);
    for (const bad of [good.slice(0, good.lastIndexOf(".")), `2${good.slice(1)}`, "1.1.8901063139375x", "1.1.8901063139374-0", "1.1.8901063139374-100", "1.1.8901063139370", "1.1.lRice-0g", "1.1.lRice-999999g", "1.1.l%E0%A4%A", "1.1.l", "hello", "1.0."])
      expect(decodeBasket(`#${bad}`).k, bad).toBe("broken");
    expect(decodeBasket("").k).toBe("empty");
    expect(decodeBasket("#").k).toBe("empty");
  });
  it("script text is refused when read and removed when written", () => {
    for (const x of ["<img src=x onerror=alert(1)>", "a\u0000b", "a\u202eb"]) expect(decodeBasket(`#1.1.l${encodeURIComponent(x)}`).k).toBe("broken");
    expect(read(`#${code([loose("<b>Rice</b>")])}`)[0].name).toBe("bRice/b");
  });
  it("size limits: 40 packets + 8 loose fit; more goes to the link; an oversized code is not read", () => {
    const many = (n: number) => Array.from({ length: n }, (_, i) => packet(["8901063139374", "7622202818332"][i % 2]));
    expect(encodeBasket([...many(40), ...Array.from({ length: 8 }, () => loose("Toor dal"))]).ok).toBe(true);
    expect(encodeBasket(many(80))).toEqual({ ok: false, reason: "too_big" });
    expect(encodeBasket(many(81), 50_000).ok).toBe(true); // inside a private link
    expect(decodeBasket(`#1.1.l${"a".repeat(5000)}`).k).toBe("too_big");
    expect(decodeBasket(`#1.81.${Array(81).fill("8901063139374").join(".")}`).k).toBe("too_big");
    expect(CODE_MAX).toBeLessThanOrEqual(800);
  });
});

const current = (o: Partial<Current> = {}): Current => ({ scanId: "off:8901063139374", product: { name: "Namkeen", brand: "B", variant: null, netQty: "500", netUnit: "g", dataSource: "open_food_facts", barcode: "8901063139374" } as Current["product"], nutrients: [rec({ nutrientId: "total_sugars", declaredValue: "10", basis: "per_100g" })], ingredients: "Rice, salt", ...o });
const member = (o: object = {}) => ({ id: "m", name: "Asha", ageBand: "adult", diet: "unspecified", allergens: ["peanut"], references: [], age: 34, ...o }) as never;
const row = (lines: Line[], a: Answer, m = member()) => familyCheck(checkItems(basketItems(read(`#${code(lines)}`), { "8901063139374": a })), [m])[0];
const counts = (r: ReturnType<typeof row>) => [r.avoid.length, r.check.length, r.fits, r.unchecked.length];

describe("an allergen is never lost or shown as nothing found", () => {
  it("known only from tags, on a record with no nutrition", () => {
    expect(counts(row([packet()], { k: "found", current: current({ nutrients: [], ingredients: null, allergenTags: ["en:peanuts"] }) }))).toEqual([1, 0, 0, 0]);
  });
  it("looking, busy and no record are not checked, never nothing found, even with no restriction", () => {
    for (const a of [{ k: "looking" }, { k: "busy" }, { k: "none" }, { k: "unsure", current: null }] as Answer[]) {
      expect(counts(row([packet()], a)), a.k).toEqual([0, 0, 0, 1]);
      expect(counts(row([packet()], a, member({ allergens: [] }))), a.k).toEqual([0, 0, 0, 1]);
    }
  });
  it("an unconfirmed product can still warn, but never clears", () => {
    expect(counts(row([packet()], { k: "unsure", current: current({ ingredients: "Groundnut, salt" }) }))).toEqual([1, 0, 0, 0]);
    expect(counts(row([packet()], { k: "unsure", current: current() }))).toEqual([0, 0, 0, 1]);
  });
  it("a loose item is flagged by its name; otherwise not checked", () => {
    expect(counts(row([loose("Groundnut oil")], { k: "none" }))).toEqual([1, 0, 0, 0]);
    expect(counts(row([loose("Rice")], { k: "none" }))).toEqual([0, 0, 0, 1]);
  });
  it("a record without an ingredient list is not nothing found for anyone", () => {
    const a: Answer = { k: "found", current: current({ ingredients: null }) };
    expect(counts(row([packet()], a))).toEqual([0, 1, 0, 0]);
    expect(counts(row([packet()], a, member({ allergens: [], ageBand: "child_4_8", age: null })))).toEqual([0, 0, 0, 1]);
  });
  it("a list in another script can't be read, so it is insufficient; its tags still count", () => {
    const kn = "ಅಕ್ಕಿ, ಕಡಲೆಕಾಯಿ, ಉಪ್ಪು (INS 322)";
    expect(allergenAlerts({ ingredients: kn }).find((x) => x.id === "peanut")!.state).toBe("insufficient");
    expect(allergenAlerts({ ingredients: `${kn} peanut` }).find((x) => x.id === "peanut")!.state).toBe("present");
    expect(dietAlert("jain", kn).state).toBe("insufficient");
    expect(counts(row([packet()], { k: "found", current: current({ ingredients: kn }) }))).toEqual([0, 1, 0, 0]);
  });
  it("a clean, complete record is nothing found", () => {
    expect(counts(row([packet()], { k: "found", current: current() }))).toEqual([0, 0, 1, 0]);
  });
  it("what a private link stored still warns when the lookup fails or finds less", () => {
    const stored = { name: "Chikki", qty: 1, ref: null, code: "8901063139374", ing: "Jaggery, groundnut", amounts: {} };
    const card = { store: "s", facts: [{ id: "f1", kind: "missing" as const, item: "Mystery", nutrientId: null }], basket: [stored] };
    for (const a of [{ k: "busy" }, { k: "found", current: current() }] as Answer[]) {
      const r = familyCheck(checkItems(cardItems(card, { "8901063139374": a })), [member()])[0];
      expect(counts(r), a.k).toEqual([1, 0, 0, 1]);
    }
  });
});

it("the WhatsApp text holds the link and the biggest sources, nothing else", () => {
  const text = basketMessage("https://x.test/basket#1.1.8901063139374", { balance: null, notChecked: ["Mystery"], topSugar: [{ item: "Namkeen", display: "50 g" }], topSodium: [] }, "en");
  expect(text).toContain("https://x.test/basket#1.1.8901063139374");
  expect(text).toContain("Namkeen (50 g)");
  expect(text).not.toMatch(/avoid|peanut|Asha|₹/i);
});

describe("cancelling a paid bill", () => {
  const T = new Date(2026, 11, 27, 10);
  const paid = (id: string, by: "cash" | "upi") => payBill({ ...newBill(id, T), lines: [loose("Rice", { worthPaise: 2000 })] }, by, T)!;
  it("leaves the totals, stays in the list and the CSV, survives storage", () => {
    const bills = [cancelBill(paid("b1", "cash"), T), paid("b2", "upi")];
    expect(dayTotals(bills, "2026-12-27")).toEqual({ count: 1, cashPaise: 0, upiPaise: 2000, totalPaise: 2000 });
    expect(billsCsv(bills).split("\n").slice(0, 3)).toEqual(["date,time,items,items_total,round_off,paid,paid_by,status", "2026-12-27,10:00,1,20.00,0.00,0.00,cash,cancelled", "2026-12-27,10:00,1,20.00,0.00,20.00,upi,paid"]);
    expect(readPaidBill(JSON.parse(JSON.stringify(bills[0])))).toEqual(bills[0]);
  });
});
