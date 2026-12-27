// Another pack size: a new ₹10 barcode takes the ₹20 pack's values only for the same brand, name and flavour.
import { describe, expect, it } from "vitest";
import { rec } from "@/nutrition/testkit";
import type { NutrientId } from "@/types/nutrition";
import { mergeLayers, toPayload } from "../merger";
import { otherPack, packFromCache, sameProduct, type PackCandidate, type Wanted } from "./layer1-cache";

const values = (v: Partial<Record<NutrientId, string>>) => Object.entries(v).map(([id, x]) => rec({ nutrientId: id as NutrientId, declaredValue: x, declaredUnit: id === "energy" ? "kcal" : id === "sodium" ? "mg" : "g", basis: "per_100g", source: "open_food_facts", extractionState: "external_record", evidenceStatus: "external_community", netQty: "120", netUnit: "g" }));
const FULL = { energy: "480", protein: "7", carbohydrate: "68", total_sugars: "22", added_sugars: "20", total_fat: "20", saturated_fat: "9", sodium: "300" };
const pack = (o: Partial<PackCandidate> = {}): PackCandidate => ({ barcode: "8901063139206", brand: "Britannia", name: "Bourbon", variant: null, pack: "120 g", sameCompany: true, nutrients: values(FULL), ingredients: "Wheat flour, sugar", allergenTags: [], tracesTags: [], ...o });
const want: Wanted = { barcode: "8901063139374", brand: "Britannia", name: "Bourbon Biscuits" };

describe("otherPack", () => {
  it("₹10 pack ← ₹20 pack: same values, labelled with the pack they come from, never as matched", () => {
    const l = otherPack(want, [pack()])!;
    expect(l).toMatchObject({ layer: 1, origin: "other_pack", fromPack: "120 g" });
    expect(l.nutrients[0]).toMatchObject({ declaredValue: "480", source: "other_pack", evidenceStatus: "other_pack", netQty: null }); // the other pack's weight is not this one's
    const m = mergeLayers([l]);
    expect(m.fromPack).toBe("120 g");
    expect(toPayload(m, want.barcode)).toMatchObject({ energy_kcal: 480, confidence_badge: "estimated", is_locked: false, allergens_checked: false });
  });
  it("the same company number is not enough: another product, flavour or brand is refused", () => {
    for (const [name, o] of Object.entries({
      product: { name: "Milk Bikis" },
      flavour: { name: "Bourbon Cashew" },
      brand: { brand: "Sunfeast" },
      "no name": { name: null },
    }))
      expect(otherPack(want, [pack(o)]), name).toBeNull();
    expect(otherPack({ ...want, variant: "Cashew" }, [pack()])).toBeNull();
    expect(otherPack({ ...want, variant: "Cashew" }, [pack({ name: "Bourbon Cashew" })])).not.toBeNull();
  });
  it("a barcode alone never finds a pack: brand and name must be known", () => {
    expect(otherPack({ barcode: want.barcode, brand: null, name: null }, [pack()])).toBeNull();
    expect(otherPack({ barcode: want.barcode, brand: "Britannia", name: null }, [pack()])).toBeNull();
  });
  it("packs that contradict each other, or values that cannot be right, are not used", () => {
    expect(otherPack(want, [pack(), pack({ barcode: "8901063012530", nutrients: values({ ...FULL, total_sugars: "37" }) })])).toBeNull();
    expect(otherPack(want, [pack({ nutrients: values({ ...FULL, total_sugars: "75" }) })])).toBeNull();
    expect(otherPack(want, [pack({ barcode: want.barcode })])).toBeNull(); // itself
  });
  it("allergen tags of every matching pack are kept", () => {
    expect(otherPack(want, [pack({ allergenTags: ["en:milk"] }), pack({ barcode: "8901063012530", allergenTags: ["en:gluten"] })])!.allergenTags).toEqual(["en:milk", "en:gluten"]);
  });
});

describe("sameProduct on real Open Food Facts spellings", () => {
  const same = (a: [string, string], b: [string, string]) => sameProduct({ barcode: null, brand: a[0], name: a[1] }, pack({ brand: b[0], name: b[1] }));
  it("forgives a misspelt brand, a repeated brand and a pack size in the name", () => {
    expect(same(["Britannia", "Bourbon"], ["Britania", "BOURBON 120g"])).toBe(true);
    expect(same(["Cadbury", "Dairy Milk"], ["Cadbury", "Cadbury Dairy Milk"])).toBe(true);
    expect(same(["Britannia", "Good Day Cashew"], ["Britannia", "Good Day Cashew Cookies"])).toBe(true);
  });
  it("keeps different products apart", () => {
    expect(same(["Cadbury", "Dairy Milk"], ["Cadbury", "Dairy Milk Silk"])).toBe(false);
    expect(same(["Haldiram's", "Chips"], ["Haldiram's", "Cookies"])).toBe(false);
    expect(same(["Lay's", "Magic Masala"], ["Lay's", "Classic Salted"])).toBe(false);
  });
});

it("a cached row that is not a product is ignored", () => {
  expect(packFromCache({ key: "8901063139374", payload: { kind: "not_found" }, same_company: true })).toBeNull();
  expect(packFromCache({ key: "x", payload: null, same_company: false })).toBeNull();
});
