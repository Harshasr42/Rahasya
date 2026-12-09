// R3: the summary people can use. Only confirmed lines count; amounts come from the engine; groups only compare like
// with like; family data never enters the facts or the message.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { rec } from "@/nutrition/testkit";
import type { NutrientRecord } from "@/types/nutrition";
import { addBillLines, setLineLookup, type Line, type Lookup } from "./basket";
import { billFacts } from "./billFacts";
import { atAGlance, buildMessage, isConfirmed, itemCard } from "./billView";

const ext = { source: "open_food_facts", extractionState: "external_record", evidenceStatus: "external_community" } as const;
const r = (nutrientId: NutrientRecord["nutrientId"], declaredValue: string, basis: "per_100g" | "per_100ml" = "per_100g", declaredUnit: NutrientRecord["declaredUnit"] = "g") => rec({ nutrientId, declaredValue, basis, declaredUnit, ...ext });
const product = (name: string, netQty: string | null = null, netUnit: "g" | "ml" | null = null) => ({ name, brand: null, variant: null, netQty, netUnit, servingQty: null, servingUnit: null, piecesPerServing: null, fssaiLicence: null, barcode: "8901063011236" });
const nut = (name: string, nutrients: NutrientRecord[], netQty: string | null = null, netUnit: "g" | "ml" | null = null): Lookup => ({ k: "nutrition", product: product(name, netQty, netUnit), nutrients, missing: [], source: "open_food_facts" });

let seq = 0;
function bill(name: string, extra: Partial<Parameters<typeof addBillLines>[1][number]> = {}, lookup?: Lookup, confirm = true): Line {
  let [l] = addBillLines([], [{ name, qty: 1, pricePaise: 1000, ...extra }], () => ++seq);
  if (lookup) l = setLineLookup([l], l.id, lookup, confirm ? "user" : undefined)[0];
  return l;
}

describe("item card", () => {
  it("pack × qty kept apart; the whole purchase comes from the engine", () => {
    const l = bill("BRIT CAKE", { qty: 2, packText: "100G" }, nut("Cake", [r("total_sugars", "25")]));
    const c = itemCard(l);
    expect(c.purchase).toBe("2 × 100 g pack (200 g bought)");
    expect(c.per100.find((x) => x.nutrientId === "total_sugars")?.display).toBe("25.0 g");
    expect("blocked" in c.whole ? null : c.whole.find((x) => x.nutrientId === "total_sugars")?.display).toBe("50.0 g");
    expect(c).toMatchObject({ confirmedBy: "user", source: "open_food_facts" });
  });
  it("a weighed line uses its sold weight, never the pack size", () => {
    const l = bill("PANEER", { soldWeight: { amount: "250", unit: "g" }, packText: "1KG" }, nut("Paneer", [r("protein", "18")], "1000", "g"));
    const c = itemCard(l);
    expect(c.purchase).toBe("250 g bought");
    expect("blocked" in c.whole ? null : c.whole.find((x) => x.nutrientId === "protein")?.display).toBe("45.0 g");
  });
  it("g bought against per-100 ml values: the engine refuses, and the card says why", () => {
    const l = bill("JUICE", { soldWeight: { amount: "500", unit: "g" } }, nut("Juice", [r("total_sugars", "10", "per_100ml")]));
    expect(itemCard(l).whole).toEqual({ blocked: "unit_mismatch" });
  });
  it("unknown pack size → can't work out the whole amount", () => {
    expect(itemCard(bill("CAKE", {}, nut("Cake", [r("total_sugars", "25")]))).whole).toEqual({ blocked: "pack_size_unknown" });
  });
});

describe("at a glance", () => {
  it("ranks the same nutrient, unit and basis; groups under 2 items are not ranked", () => {
    const g = atAGlance([bill("A", {}, nut("A", [r("total_sugars", "14")])), bill("B", {}, nut("B", [r("total_sugars", "25"), r("saturated_fat", "3")]))]);
    expect(g).toEqual([{ nutrientId: "total_sugars", basis: "g", items: [{ name: "B", display: "25.0 g" }, { name: "A", display: "14.0 g" }] }]);
  });
  it("salt and sodium are never ranked together", () => {
    expect(atAGlance([bill("A", {}, nut("A", [r("sodium", "0.4")])), bill("B", {}, nut("B", [r("salt", "1")]))])).toEqual([]);
  });
  it("per 100 g and per 100 ml are never ranked together", () => {
    expect(atAGlance([bill("A", {}, nut("A", [r("total_sugars", "10", "per_100g")])), bill("B", {}, nut("B", [r("total_sugars", "11", "per_100ml")]))])).toEqual([]);
  });
});

describe("unconfirmed lines", () => {
  const confirmedA = bill("A", {}, nut("A", [r("total_sugars", "10")]));
  const confirmedB = bill("B", {}, nut("B", [r("total_sugars", "20")]));
  const suggested = bill("C BILL", {}, { k: "match", status: "suggested", candidates: [{ source: "catalogue", barcode: null, catalogueId: "c", brand: "C", name: "C", variant: null, packText: null, score: 1 }] });
  // Even a line that somehow carries values is not used until the user confirms it.
  const unconfirmedValues = bill("D BILL", {}, nut("D", [r("total_sugars", "99")]), false);
  const lines = [confirmedA, confirmedB, suggested, unconfirmedValues];
  it("are left out of at-a-glance and the message's nutrition lines, and listed to check on the packet", () => {
    expect(isConfirmed(unconfirmedValues)).toBe(false);
    expect(atAGlance(lines)[0].items.map((i) => i.name)).toEqual(["B", "A"]);
    const m = buildMessage(lines, { includePrices: false, storeName: "S", appUrl: "u" });
    expect(m).not.toContain("99");
    expect(m).toContain("Check these on the packet:\n- C BILL\n- D BILL");
    expect(m).toContain("Most total sugars per 100 g among these items: B (20.0 g), A (10.0 g)");
  });
  it("the message can be written in Kannada", () => {
    expect(buildMessage(lines, { includePrices: false, storeName: "S", appUrl: "u", lang: "kn" })).toContain("ಇವುಗಳನ್ನು ಪ್ಯಾಕೆಟ್‌ನಲ್ಲಿ ಪರಿಶೀಲಿಸಿ:");
  });
});

describe("no family data leaves the device's family check", () => {
  it("facts, message and shared bill code never read family data", () => {
    const lines = [bill("A", { packText: "100G" }, nut("A", [r("total_sugars", "10")]))];
    const out = JSON.stringify([billFacts(lines), buildMessage(lines, { includePrices: true, storeName: "S", appUrl: "u" })]);
    expect(out).not.toMatch(/member|profile|family/i);
    for (const f of ["billView.ts", "billFacts.ts", "basket.ts", "billCard.tsx"]) expect(readFileSync(join(__dirname, f), "utf8"), f).not.toMatch(/@\/family|familyLens|WhoIsThisFor/);
  });
});

describe("at a glance ties", () => {
  it("items that all have the same value are not ranked", () => {
    expect(atAGlance([bill("A", {}, nut("A", [r("saturated_fat", "9")])), bill("B", {}, nut("B", [r("saturated_fat", "9.0")]))])).toEqual([]);
  });
});
