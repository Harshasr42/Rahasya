// Retail Connect Phase 1: what the customer's page is told about a bill must match the bill. One test per defect.
import { describe, expect, it, vi } from "vitest";
import { familyCheck } from "@/family/basketFit";
import { rec } from "@/nutrition/testkit";
import type { ProductInfo } from "@/contracts";
import type { Current } from "@/lib/productView";
import { billFacts, cardFacts } from "./billFacts";
import { itemCard } from "./billView";
import { basketInsights, buildBasket, kindOf } from "./basketInsights";
import { CardBodyZ, type CardBody } from "./billCard";
import type { Line, Lookup } from "./basket";

const view = vi.hoisted(() => ({ current: null as unknown }));
vi.mock("@/lib/products", () => ({ lookupBarcodeClient: async () => ({ k: "product", current: view.current, incomplete: false }) }));
const { liveRetailLookup } = await import("./liveLookup");

const product = (o: Partial<ProductInfo> = {}) => ({ name: "Namkeen", brand: "Brand", variant: null, netQty: "500", netUnit: "g", servingQty: null, servingUnit: null, piecesPerServing: null, fssaiLicence: null, barcode: "8901063139374", dataSource: "open_food_facts", retrievedAt: null, ...o }) as ProductInfo;
const nutrients = [rec({ nutrientId: "total_sugars", declaredValue: "10", basis: "per_100g" }), rec({ nutrientId: "sodium", declaredValue: "500", declaredUnit: "mg", basis: "per_100g" }), rec({ nutrientId: "saturated_fat", declaredValue: "5", basis: "per_100g" })];
type Found = Extract<Lookup, { k: "nutrition" }>;
const line = (n = 0, lk: Partial<Found> = {}, o: Partial<Line> = {}): Line => ({ id: `l${n}`, barcode: String(8901063139374 + n), qty: 1, item: null, manualPricePaise: null, lookup: { k: "nutrition", product: product(), nutrients, missing: [], source: "open_food_facts", ingredients: "Rice", ...lk }, ...o });
const member = (o: object = {}) => ({ id: "m", name: "Asha", ageBand: "adult", diet: "unspecified", allergens: ["peanut"], references: [], age: 34, ...o }) as never;
const card = (lines: Line[]): CardBody => ({ store: "s", facts: cardFacts(billFacts(lines)) as CardBody["facts"], basket: buildBasket(lines) });
/** The family check on what the customer's phone really receives. */
const check = (lines: Line[], m = member()) => familyCheck(CardBodyZ.parse(JSON.parse(JSON.stringify(card(lines)))).basket!, [m])[0];

describe("row 1: an allergen is never lost on the way to the customer", () => {
  it("allergen after character 400", () => {
    expect(check([line(0, { ingredients: `Wheat flour, ${"edible vegetable oil, ".repeat(20)}groundnut.` })]).avoid).toHaveLength(1);
  });
  it("allergen known only from the source's tags; traces too", () => {
    expect(check([line(0, { allergenTags: ["en:peanuts"] })]).avoid).toHaveLength(1);
    expect(check([line(0, { tracesTags: ["en:peanuts"] })]).avoid).toHaveLength(1);
  });
  it("an ingredient list too long to send becomes Check, never Nothing found", () => {
    const r = check([line(0, { ingredients: "rice, ".repeat(2000) })]);
    expect([r.check.length, r.fits]).toEqual([1, 0]);
  });
  it("a contradictory record is Check", () => {
    const bad = [rec({ nutrientId: "carbohydrate", declaredValue: "10", basis: "per_100g" }), rec({ nutrientId: "total_sugars", declaredValue: "60", basis: "per_100g" })];
    expect(check([line(0, { nutrients: bad })], member({ allergens: [] })).check).toHaveLength(1);
  });
});

it("row 2: a weighed line's card amount is what was sold, as on the screen", () => {
  const l = line(0, {}, { identityConfirmedBy: "user", bill: { suggestedName: null, packText: null, soldWeight: { amount: "250", unit: "g" }, isFood: true } });
  const whole = itemCard(l).whole;
  const screen = "blocked" in whole ? null : whole.find((w) => w.nutrientId === "total_sugars")!.display;
  const fact = billFacts([l]).find((f) => f.kind === "item_amount" && f.nutrientId === "total_sugars") as { display: string };
  expect(screen).toBe("25.0 g");
  expect(fact.display).toBe(screen);
});

describe("row 3: no bill is refused or cut", () => {
  it("a very long product name", () => {
    const c = card([line(0, { product: product({ name: "Premium Roasted and Salted California Almonds Family Value Pack" + " x".repeat(20) }) })]);
    expect(CardBodyZ.safeParse(c).success).toBe(true);
    expect(c.basket![0].name.endsWith("…")).toBe(true);
  });
  it("200 items: all are checked, inside the 64 KB the link can hold", () => {
    const lines = Array.from({ length: 200 }, (_, i) => line(i, { ingredients: "rice, ".repeat(100) + (i === 199 ? "groundnut" : "salt") , allergenTags: i === 199 ? ["en:peanuts"] : [] }));
    const c = card(lines);
    expect(CardBodyZ.safeParse(c).success).toBe(true);
    expect(Buffer.byteLength(JSON.stringify({ card: c }))).toBeLessThan(60_000);
    const r = check(lines);
    expect(r.avoid).toHaveLength(1);
    expect(r.avoid.length + r.check.length + r.fits).toBe(200);
  });
  it("the biggest sources and the items with no record are kept", () => {
    const c = card([...Array.from({ length: 80 }, (_, i) => line(i, { nutrients: [rec({ nutrientId: "total_sugars", declaredValue: String(i % 50), basis: "per_100g" })] })), line(90, {}, { lookup: { k: "unidentified" }, manualName: "Mystery" })]);
    expect(basketInsights(c).topSugar[0].display).toBe("245.0 g");
    expect(basketInsights(c).notChecked).toEqual(["Mystery"]);
  });
});

it("row 4: a whole pack is not compared with a one-day limit in the basket check", () => {
  const r = check([line(0), line(1, { nutrients: nutrients.slice(0, 1) })], member({ allergens: [] }));
  expect([r.avoid, r.check, r.fits]).toEqual([[], [], 2]);
});

it("row 8: staple or treat comes from the record's category, never from the name", () => {
  expect(kindOf({ category: "en:biscuits", categoryTags: ["en:snacks", "en:sweet-snacks", "en:biscuits"] })).toBe("treat");
  expect(kindOf({ category: "Biscuits" })).toBe("treat");
  expect(kindOf({ category: "en:basmati-rices", categoryTags: ["en:rices"] })).toBe("staple");
  expect(kindOf({ category: "en:milk-chocolates" })).toBe("treat");
  expect(kindOf({ category: "en:toilet-cleaners" })).toBe("other");
  expect(kindOf({ category: null })).toBeNull();
  expect(basketInsights(card([line(0, { product: product({ name: "Toilet cleaner" }) })])).balance).toBeNull();
});

describe("row 14: a live record keeps its source, catalogue id and tags", () => {
  const cur = (dataSource: ProductInfo["dataSource"], scanId: string) => ({ scanId, product: product({ dataSource }), nutrients, ingredients: "Rice", allergenTags: ["en:peanuts"], tracesTags: ["en:milk"] }) as Current;
  it.each([["catalogue", "cat:abc", "catalogue", "abc"], ["community", "com:v:1", "community", undefined], ["open_food_facts", "off:1", "open_food_facts", undefined]] as const)("%s", async (ds, scanId, source, ref) => {
    view.current = cur(ds, scanId);
    expect(await liveRetailLookup("8901063139374")).toMatchObject({ k: "nutrition", source, allergenTags: ["en:peanuts"], tracesTags: ["en:milk"], ...(ref ? { ref } : {}) });
    if (!ref) expect(((await liveRetailLookup("8901063139374")) as Found).ref).toBeUndefined();
  });
});
