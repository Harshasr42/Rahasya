import { describe, expect, it } from "vitest";
import { addLine, basketSummary, billTotal, buildMessage, maskPhone, normalisePhone, removeLine, runQueue, setLookup, setManualPrice, setQty, waLink, type Line, type StoreItem } from "./basket";
import { rec } from "@/nutrition/testkit";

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
    expect(m).toContain("You bought 2 products. Nutrition information is available for 1; 1 need checking");
    expect(m).toContain("Britannia BOURBON");
    expect(m).toContain("Sugar 37.0 g");
    expect(m).toMatch(/Not available: .*Sodium/);
    expect(m).not.toContain("₹");
    expect(buildMessage(l, { includePrices: true, storeName: "Demo Mart", appUrl: "https://x" })).toContain("(partial — some prices unavailable)");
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
