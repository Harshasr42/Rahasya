import { describe, expect, it } from "vitest";
import type { CatalogueProduct } from "@/types/catalogue";
import { rec } from "@/nutrition/testkit";
import { observations, weekInsight, weekStrip } from "./observations";
import type { LogEntry, Member } from "./model";

const m: Member = { id: "m1", updatedAt: "", deviceId: "d", deletedAt: null, name: "Amma", ageBand: "adult", sex: "female", colour: 0, diet: "veg", allergens: [], healthNotes: [], references: [], consentAt: "x", isSelf: true, fieldTimes: {} };
const e = (id: string, day: string, sodium: string | null): LogEntry => ({
  id, updatedAt: "", deviceId: "d", deletedAt: null, memberId: "m1", day, productLabel: "p", productRef: "r", sourceLabel: "s", portion: { kind: "servings", count: "1" },
  amounts: { energy: { value: null, formula: null }, protein: { value: null, formula: null }, total_sugars: { value: null, formula: null }, added_sugars: { value: null, formula: null }, saturated_fat: { value: null, formula: null }, trans_fat: { value: null, formula: null }, sodium: { value: sodium, formula: null }, fibre: { value: null, formula: null } },
  records: [], sample: false,
});
const days = ["2026-12-01", "2026-12-02", "2026-12-03"];

describe("observations (counts only)", () => {
  it("nothing logged", () => expect(observations(m, [], days)).toEqual([{ key: "fam.obs.nothing", vars: {} }]));
  it("counts days over the WHO sodium limit and incomplete days, never colouring incomplete ones", () => {
    const entries = [e("a", "2026-12-01", "2.5"), e("b", "2026-12-02", "0.5"), e("c", "2026-12-03", null)];
    expect(weekStrip(m, entries, days).find((r) => r.nutrientId === "sodium")!.cells.map((c) => c.status)).toEqual(["over", "ok", "incomplete"]);
    const o = observations(m, entries, days);
    expect(o).toContainEqual({ key: "fam.obs.logged", vars: { n: 3, total: 3 } });
    expect(o).toContainEqual({ key: "fam.obs.over", vars: { nutrient: "sodium", n: 1 } });
    expect(o).toContainEqual({ key: "fam.obs.incomplete", vars: { nutrient: "sodium", n: 1 } });
  });
});

const cat = (id: string, sodiumMg: string, over: Partial<CatalogueProduct> = {}): CatalogueProduct => ({
  id, name: `Namkeen ${id}`, brand: "Brand", variant: `V${id}`, netQty: "150", netUnit: "g", barcode: null, category: "namkeen",
  servingQty: "30", servingUnit: "g", ingredients: "Gram flour, edible vegetable oil, salt", allergensDeclared: "None declared",
  fssaiLicence: null, evidenceStatus: "double_transcribed", lastVerifiedAt: "2026-12-05", recallStatus: "not_checked_by_app", isSample: false,
  nutrients: [
    rec({ nutrientId: "sodium", declaredValue: sodiumMg, declaredUnit: "mg", basis: "per_100g", source: "catalogue_double_transcription", evidenceStatus: "double_transcribed", productId: id }),
    rec({ nutrientId: "total_sugars", declaredValue: "2", basis: "per_100g", source: "catalogue_double_transcription", evidenceStatus: "double_transcribed", productId: id }),
    rec({ nutrientId: "saturated_fat", declaredValue: "8", basis: "per_100g", source: "catalogue_double_transcription", evidenceStatus: "double_transcribed", productId: id }),
  ],
  ...over,
});
const fromCat = (id: string, day: string, sodium: string, ref = `cat:${id}`): LogEntry => ({ ...e(`${id}-${day}`, day, sodium), productRef: ref, productLabel: `Namkeen ${id}` });

describe("weekInsight (F4)", () => {
  it("nothing logged → null", () => expect(weekInsight(m, [], days)).toBeNull());

  it("picks the nutrient over the member's own limit, ranks top contributors and counts over-days", () => {
    const entries = [fromCat("A", "2026-12-01", "1.8"), fromCat("A", "2026-12-02", "1.8"), fromCat("B", "2026-12-02", "0.6"), e("x", "2026-12-03", null)];
    const w = weekInsight(m, entries, days)!;
    expect(w.nutrientId).toBe("sodium");
    expect(w.hasRef).toBe(true);
    expect(w.overDays).toBe(1); // 12-02: 2.4 g > WHO 2 g; 12-01: 1.8 g is not over
    expect(w.loggedDays).toBe(3);
    expect(w.contributors).toEqual([
      { productRef: "cat:A", label: "Namkeen A", amount: "3.6", times: 2 },
      { productRef: "cat:B", label: "Namkeen B", amount: "0.6", times: 1 },
    ]); // the entry without a sodium value is not counted as 0
  });

  it("no day over → follows the focus and offers no swap", () => {
    const w = weekInsight(m, [fromCat("A", "2026-12-01", "0.5")], days, [cat("A", "900"), cat("B", "300")])!;
    expect(w.overDays).toBe(0);
    expect(w.nutrientId).toBe("sodium");
    expect(w.swap).toBeNull();
  });

  it("lists logged products whose stored label contradicts itself, once each", () => {
    const bad = [rec({ nutrientId: "total_sugars", declaredValue: "30", basis: "per_100g" }), rec({ nutrientId: "carbohydrate", declaredValue: "10", basis: "per_100g" })];
    const entries = [{ ...fromCat("A", "2026-12-01", "0.2"), records: bad }, { ...fromCat("A", "2026-12-02", "0.2"), records: bad }, fromCat("B", "2026-12-02", "0.2")];
    expect(weekInsight(m, entries, days)!.checkPacket).toEqual([{ productRef: "cat:A", label: "Namkeen A" }]);
  });

  it("one swap only through findAlternatives: same category, lower at 100 g, fits the member", () => {
    const entries = [fromCat("A", "2026-12-01", "2.5")];
    const w = weekInsight(m, entries, days, [cat("A", "900"), cat("B", "300"), cat("C", "100", { category: "biscuits" })])!;
    expect(w.swap).toMatchObject({ from: "Namkeen A", nutrientId: "sodium", original: "900 mg", alternative: "300 mg", basis: "g" });
    expect(w.swap!.product.id).toBe("B");
  });

  it("never offers a swap that hits the member's allergen or diet, or for a product not in the catalogue", () => {
    const entries = [fromCat("A", "2026-12-01", "2.5")];
    const milky = cat("B", "300", { ingredients: "Gram flour, milk solids, salt", allergensDeclared: "Contains milk" });
    expect(weekInsight({ ...m, allergens: ["milk"] }, entries, days, [cat("A", "900"), milky])!.swap).toBeNull();
    const eggy = cat("B", "300", { ingredients: "Gram flour, egg, salt" });
    expect(weekInsight(m, entries, days, [cat("A", "900"), eggy])!.swap).toBeNull(); // m is veg
    expect(weekInsight(m, [fromCat("Z", "2026-12-01", "2.5", "local:z")], days, [cat("B", "300")])!.swap).toBeNull();
  });

  it("matches an Open Food Facts log entry to the catalogue by barcode", () => {
    const w = weekInsight(m, [fromCat("A", "2026-12-01", "2.5", "off:8901234567890")], days, [cat("A", "900", { barcode: "8901234567890" }), cat("B", "300")])!;
    expect(w.swap?.product.id).toBe("B");
  });
});
