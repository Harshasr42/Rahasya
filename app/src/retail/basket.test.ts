import { describe, expect, it } from "vitest";
import { addLine, basketSummary, billTotal, maskPhone, normalisePhone, removeLine, runQueue, setLookup, setManualPrice, setQty, waLink, type Line, type StoreItem } from "./basket";
import { rec } from "@/nutrition/testkit";
import { buildMessage } from "./billView";

const master: StoreItem[] = [{ barcode: "8901063139374", name: "Britannia Bourbon 60g", category: "Biscuits", pricePaise: 3000 }];
const product = { name: "BOURBON", brand: "Britannia", variant: "60g", netQty: "60", netUnit: "g" as const, servingQty: null, servingUnit: null, piecesPerServing: null, fssaiLicence: null };
const nutr = [
  rec({ nutrientId: "total_sugars", declaredValue: "37", basis: "per_100g", source: "open_food_facts", extractionState: "external_record", evidenceStatus: "external_community", netQty: "60", netUnit: "g" }),
  rec({ nutrientId: "sodium", declaredValue: null, unavailableReason: "not_extracted", basis: "per_100g", source: "open_food_facts", extractionState: "external_record", evidenceStatus: "external_community" }),
];

describe("simulated billing", () => {
  it("adds lines, merges repeats, validates barcode and qty", () => {
    let l: Line[] = addLine([], "8901063139374", master, "a");
    l = addLine(l, "8901063139374", master, "b");
    expect(l).toHaveLength(1);
    expect(l[0].qty).toBe(2);
    expect(() => addLine(l, "12ab", master, "c")).toThrow();
    expect(() => setQty(l, "a", 0)).toThrow();
    expect(() => setQty(l, "a", 100)).toThrow();
    expect(removeLine(l, "a")).toEqual([]);
  });
  it("unknown item: no invented price → partial total; manual price is labelled and counted", () => {
    let l = addLine(addLine([], "8901063139374", master, "a"), "8901234567890", master, "b");
    expect(billTotal(l)).toEqual({ paise: 3000, partial: true, unpriced: 1 });
    l = setManualPrice(l, "b", 2500);
    expect(billTotal(l)).toEqual({ paise: 5500, partial: false, unpriced: 0 });
  });
  it("summary: per 100 g and per packet from the engine; missing stays missing; no basket-wide nutrient sum", () => {
    let l = addLine(addLine([], "8901063139374", master, "a"), "8901234567890", master, "b");
    l = setLookup(l, "8901063139374", { k: "nutrition", product, nutrients: nutr, missing: ["sodium"], source: "open_food_facts" });
    l = setLookup(l, "8901234567890", { k: "unidentified" });
    const s = basketSummary(l);
    expect(s).toMatchObject({ total: 2, withNutrition: 1, needsChecking: 1 });
    const b = s.products[0];
    expect(b.rows.find((r) => r.nutrientId === "total_sugars")).toEqual({ nutrientId: "total_sugars", per100: "37.0 g", perPack: "22.2 g" });
    expect(b.rows.find((r) => r.nutrientId === "sodium")).toEqual({ nutrientId: "sodium", per100: null, perPack: null });
    expect(Object.keys(s)).not.toContain("totalSugars");
  });
  it("message uses real bill data, hides prices unless opted in, flags missing data", () => {
    let l = addLine(addLine([], "8901063139374", master, "a"), "8901234567890", master, "b");
    l = setLookup(l, "8901063139374", { k: "nutrition", product, nutrients: nutr, missing: ["sodium"], source: "open_food_facts" });
    l = setLookup(l, "8901234567890", { k: "unidentified" });
    const m = buildMessage(l, { includePrices: false, storeName: "Demo Mart", appUrl: "https://x" });
    expect(m).toContain("1. Britannia BOURBON · 1 × 60 g pack (60 g bought) · per 100 g: Total sugars 37.0 g");
    expect(m).toMatch(/Check these on the packet:\n- Item 8901234567890/);
    expect(m).not.toContain("Sodium"); // not on the record: left out, never filled in
    expect(m).not.toContain("₹");
    expect(buildMessage(l, { includePrices: true, storeName: "Demo Mart", appUrl: "https://x" })).toContain("Total: ₹30.00 (partial, some prices unavailable)");
  });
  it("phone validation and masking; link only for a valid number", () => {
    expect(normalisePhone("98765 43210")).toBe("919876543210");
    expect(normalisePhone("+91 98765-43210")).toBe("919876543210");
    expect(normalisePhone("12345")).toBeNull();
    expect(normalisePhone("5876543210")).toBeNull();
    expect(maskPhone("919876543210")).toBe("+91 98xxxxxx10");
    expect(waLink("919876543210", "a b")).toBe("https://wa.me/919876543210?text=a%20b");
    expect(() => waLink("12", "x")).toThrow();
  });
  it("lookup queue never runs more than 2 at once", async () => {
    let active = 0;
    let peak = 0;
    await runQueue(Array.from({ length: 30 }, (_, i) => i), async () => {
      active++;
      peak = Math.max(peak, active);
      await new Promise((r) => setTimeout(r, 1));
      active--;
    });
    expect(peak).toBe(2);
  });
});

import { applyLookup, parseRupees, restoreBill, serializeBill, setManualName, statsCsv } from "./basket";
import { ITEM_MASTER } from "./store";
import { gtinValid } from "@/lib/productView";

describe("Retail safeguards", () => {
  it("S2: a late lookup for an old bill (or another session) never changes the current bill", () => {
    const lines = addLine([], "8901063139374", master, "a");
    const cur = { billId: "b2", sessionId: "s1", lines };
    const late = applyLookup(cur, { billId: "b1", sessionId: "s1", barcode: "8901063139374" }, { k: "unidentified" });
    expect(late).toBe(lines);
    expect(applyLookup(cur, { billId: "b2", sessionId: "s0", barcode: "8901063139374" }, { k: "unidentified" })).toBe(lines);
    expect(applyLookup(cur, { billId: "b2", sessionId: "s1", barcode: "8901063139374" }, { k: "unidentified" })[0].lookup.k).toBe("unidentified");
  });
  it("S2: out-of-order answers within a bill each land on their own line", () => {
    let l = addLine(addLine([], "8901063139374", master, "a"), "8901234567890", master, "b");
    const cur = () => ({ billId: "b", sessionId: "s", lines: l });
    l = applyLookup(cur(), { billId: "b", sessionId: "s", barcode: "8901234567890" }, { k: "unidentified" });
    l = applyLookup(cur(), { billId: "b", sessionId: "s", barcode: "8901063139374" }, { k: "failed", reason: "offline" });
    expect(l.map((x) => x.lookup.k)).toEqual(["failed", "unidentified"]);
  });
  it("S1: the saved bill has no customer field; tampered data is refused; pending lookups are re-asked", () => {
    const l = setManualName(addLine([], "8901234567890", master, "a"), "a", "Loose dal");
    const raw = serializeBill("b1", l);
    expect(raw).not.toMatch(/phone|consent|\+91|wa\.me/i);
    expect(restoreBill(raw)).toEqual({ billId: "b1", lines: l });
    expect(restoreBill('{"v":1,"billId":"x","lines":[{"barcode":"<script>"}]}')).toBeNull();
    expect(restoreBill("not json")).toBeNull();
  });
  it("S5: prices are typed rupees with ≤ 2 decimals, or nothing", () => {
    expect(parseRupees("25")).toBe(2500);
    expect(parseRupees("25.5")).toBe(2550);
    expect(parseRupees("0.1")).toBe(10);
    for (const bad of ["", "0", "-3", "2.555", "1e3", "abc", "₹20"]) expect(parseRupees(bad)).toBeNull();
  });
  it("S3: the store-internal code (prefix 20–29) is a valid symbology and is in the item master", () => {
    const code = ITEM_MASTER.find((m) => m.barcode.startsWith("20"))!.barcode;
    expect(gtinValid(code)).toBe(true);
    expect(addLine([], code, ITEM_MASTER, "a")[0].item?.pricePaise).toBe(9000);
  });
  it("dashboard CSV has counts only", () => {
    const csv = statsCsv({ bills: 2, processed: 5, identified: 4, missing: 1, summaries: 2, consents: 1 }, "2026-12-06");
    expect(csv.split("\n")[0]).toBe("date,metric,count");
    expect(csv).toContain("2026-12-06,summaries_shared_with_consent,1");
    expect(csv).not.toMatch(/\d{10}/);
  });
});
