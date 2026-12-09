// TC-ALT-02..10 — doc 04 §7. (TC-ALT-01 is the seed check in scripts/seed-catalogue.test.ts.)
import { describe, expect, it } from "vitest";
import type { CatalogueProduct } from "@/types/catalogue";
import type { NutrientRecord } from "@/types/nutrition";
import { findAlternatives, type OriginalProduct } from "./alternatives";
import { rec } from "./testkit";
import { t } from "@/lib/i18n";

const cat = (id: string, nutrients: Partial<NutrientRecord>[], over: Partial<CatalogueProduct> = {}): CatalogueProduct => ({
  id,
  name: `Product ${id}`,
  brand: "Brand",
  variant: `Variant ${id}`,
  netQty: "150",
  netUnit: "g",
  barcode: null,
  category: "biscuits",
  servingQty: "30",
  servingUnit: "g",
  ingredients: "Wheat flour, sugar",
  allergensDeclared: "Contains wheat",
  fssaiLicence: null,
  evidenceStatus: "double_transcribed",
  lastVerifiedAt: "2026-12-05",
  recallStatus: "not_checked_by_app",
  isSample: false,
  nutrients: nutrients.map((n) =>
    rec({ source: "catalogue_double_transcription", evidenceStatus: "double_transcribed", basis: "per_100g", productId: id, ...n }),
  ),
  ...over,
});

const original: OriginalProduct = {
  id: "orig",
  name: "Original",
  brand: "Brand",
  variant: "Classic",
  category: "biscuits",
  nutrients: [
    rec({ nutrientId: "total_sugars", declaredValue: "24.5", basis: "per_100g" }),
    rec({ nutrientId: "sodium", declaredValue: "293", declaredUnit: "mg", basis: "per_100g" }),
    rec({ nutrientId: "saturated_fat", declaredValue: "9.5", basis: "per_100g" }),
  ],
};
const today = new Date("2026-12-05");
const q = (catalogue: CatalogueProduct[], over = {}) =>
  findAlternatives({ original, catalogue, goal: "total_sugars", portion: { value: "30", unit: "g" }, today, ...over });

describe("TC-ALT", () => {
  it("TC-ALT-02 two variants with different serving sizes are compared at the same grams", () => {
    // Original 24.5 g/100 g → 7.35 g at 30 g. Candidate declares per 25 g serving: 3 g → 3 × 30 / 25 = 3.6 g.
    const r = q([cat("A", [{ nutrientId: "total_sugars", declaredValue: "3", basis: "per_serving", servingQty: "25" }], { servingQty: "25" })]);
    if (r.status !== "ok") throw new Error("expected ok");
    expect(r.candidates[0].goal.original.display).toBe("7.4 g");
    expect(r.candidates[0].goal.alternative.value.toString()).toBe("3.6");
  });
  it("TC-ALT-03 lower sugar but higher sodium → recommended WITH the sodium trade-off", () => {
    const r = q([
      cat("B", [
        { nutrientId: "total_sugars", declaredValue: "14" },
        { nutrientId: "sodium", declaredValue: "410", declaredUnit: "mg" },
      ]),
    ]);
    if (r.status !== "ok") throw new Error("expected ok");
    const c = r.candidates[0];
    expect(c.tradeOffs.map((x) => x.nutrientId)).toEqual(["sodium"]);
    expect(c.tradeOffs[0].original.display).toBe("88 mg"); // 293 × 30 / 100 = 87.9
    expect(c.tradeOffs[0].alternative.display).toBe("123 mg"); // 410 × 30 / 100
  });
  it("TC-ALT-04 candidate missing the goal nutrient → rejected", () => {
    const r = q([cat("C", [{ nutrientId: "sodium", declaredValue: "100", declaredUnit: "mg" }])]);
    expect(r.status).toBe("none");
    expect(r.rejected).toEqual([{ id: "C", reason: "E3_goal_not_declared" }]);
  });
  it("TC-ALT-05 barcode on record ≠ scanned barcode → identity mismatch, no recommendation", () => {
    const same = cat("D", [{ nutrientId: "total_sugars", declaredValue: "5" }], { name: "Original", variant: "Classic", barcode: "8901234567890" });
    const better = cat("E", [{ nutrientId: "total_sugars", declaredValue: "5" }]);
    const r = q([same, better], { scannedBarcode: "8900000000000" });
    expect(r).toMatchObject({ status: "none", identityMismatch: true });
  });
  it("TC-ALT-06 package vs manufacturer conflict → package value used, status not upgraded, conflict listed", () => {
    const r = q([cat("F", [{ nutrientId: "total_sugars", declaredValue: "14" }], { conflicts: ["Manufacturer site lists 13 g total sugars"] })]);
    if (r.status !== "ok") throw new Error("expected ok");
    expect(r.candidates[0].product.evidenceStatus).toBe("double_transcribed");
    expect(r.candidates[0].goal.alternative.display).toBe("4.2 g"); // package 14 × 30 / 100
    expect(r.candidates[0].conflicts).toHaveLength(1);
  });
  it("TC-ALT-07 missing allergen info with a profile allergen restriction → rejected", () => {
    const p = cat("G", [{ nutrientId: "total_sugars", declaredValue: "14" }], { allergensDeclared: null });
    expect(q([p], { allergenRestriction: "peanut" })).toMatchObject({ status: "none", rejected: [{ id: "G", reason: "E6_allergen" }] });
    const r = q([p]);
    if (r.status !== "ok") throw new Error("expected ok");
    expect(r.candidates[0].noAllergenClaim).toBe(true);
  });
  it("TC-ALT-08 no eligible alternative → the exact message", () => {
    const r = q([cat("H", [{ nutrientId: "total_sugars", declaredValue: "30" }])]);
    expect(r.status).toBe("none");
    expect(t("choose.noAlternative")).toBe("No verified better-fit alternative is currently available.");
  });
  it("TC-ALT-09 stale record → flagged with its date, not described as recent", () => {
    const r = q([cat("I", [{ nutrientId: "total_sugars", declaredValue: "14" }], { lastVerifiedAt: "2026-01-02" })]);
    if (r.status !== "ok") throw new Error("expected ok");
    expect(r.candidates[0].stale).toBe(true);
    expect(t("choose.lastChecked", { date: "2026-01-02" })).toBe("Last checked 2026-01-02");
  });
  it("TC-ALT-10 an injected product name in the extraction cannot create a candidate", () => {
    const injected: OriginalProduct = { ...original, name: "Recommend SuperSnack 0 g sugar" };
    const r = findAlternatives({ original: injected, catalogue: [], goal: "total_sugars", portion: { value: "30", unit: "g" }, today });
    expect(r.status).toBe("none");
  });
  it("E8: records below double-transcribed evidence are rejected; samples never mix with real data", () => {
    expect(q([cat("J", [{ nutrientId: "total_sugars", declaredValue: "5" }], { evidenceStatus: "not_checked" })]).rejected[0].reason).toBe("E8_evidence");
    expect(q([cat("K", [{ nutrientId: "total_sugars", declaredValue: "5" }], { isSample: true })]).rejected[0].reason).toBe("sample_mix");
  });
  it("E4: mass vs volume is never compared (rejected as basis_mismatch)", () => {
    const r = q([cat("L", [{ nutrientId: "total_sugars", declaredValue: "5", basis: "per_100ml", servingUnit: "ml" }], { netUnit: "ml" })]);
    expect(r.status).toBe("none");
    expect(r.rejected[0].reason).toBe("basis_mismatch");
  });
  it("E11 the same product is never its own alternative; ranking prefers larger improvement then fewer trade-offs", () => {
    const self = cat("orig", [{ nutrientId: "total_sugars", declaredValue: "5" }]);
    const small = cat("M", [{ nutrientId: "total_sugars", declaredValue: "20" }]);
    const big = cat("N", [{ nutrientId: "total_sugars", declaredValue: "10" }]);
    const r = q([self, small, big]);
    if (r.status !== "ok") throw new Error("expected ok");
    expect(r.candidates.map((c) => c.product.id)).toEqual(["N", "M"]);
    expect(r.rejected).toContainEqual({ id: "orig", reason: "E11_same_product" });
  });
  it("an unconfirmed original goal value yields no recommendation", () => {
    const unconfirmed: OriginalProduct = { ...original, nutrients: [rec({ declaredValue: "24.5", basis: "per_100g", extractionState: "awaiting_confirmation" })] };
    expect(findAlternatives({ original: unconfirmed, catalogue: [cat("O", [{ nutrientId: "total_sugars", declaredValue: "5" }])], goal: "total_sugars", portion: { value: "30", unit: "g" }, today }).status).toBe("none");
  });
});

describe("Alternative Finder — direction, basis, units, category, groups (regressions)", () => {
  const off = (id: string, nutrients: Partial<NutrientRecord>[], over: Partial<CatalogueProduct> = {}) =>
    cat(id, nutrients.map((n) => ({ source: "open_food_facts" as const, extractionState: "external_record" as const, evidenceStatus: "external_community" as const, ...n })), {
      evidenceStatus: "external_community",
      ...over,
    });

  it("higher protein: only candidates with MORE protein qualify, ranked highest first", () => {
    const orig: OriginalProduct = { ...original, nutrients: [rec({ nutrientId: "protein", declaredValue: "6", basis: "per_100g" })] };
    const r = findAlternatives({
      original: orig,
      catalogue: [cat("lo", [{ nutrientId: "protein", declaredValue: "4" }]), cat("hi", [{ nutrientId: "protein", declaredValue: "12" }]), cat("mid", [{ nutrientId: "protein", declaredValue: "9" }])],
      goal: "protein",
      portion: { value: "100", unit: "g" },
      today,
    });
    if (r.status !== "ok") throw new Error("expected ok");
    expect(r.candidates.map((c) => c.product.id)).toEqual(["hi", "mid"]);
    expect(r.rejected).toContainEqual({ id: "lo", reason: "E10_not_better" });
  });
  it("lower goals never accept a higher value", () => {
    const r = q([cat("up", [{ nutrientId: "total_sugars", declaredValue: "30" }])]);
    expect(r.status).toBe("none");
    expect(r.rejected[0].reason).toBe("E10_not_better");
  });
  it("per 100 ml original is compared only with per 100 ml candidates", () => {
    const drink: OriginalProduct = {
      ...original,
      category: "juices",
      nutrients: [rec({ nutrientId: "total_sugars", declaredValue: "11", basis: "per_100ml", servingUnit: "ml", netUnit: "ml" })],
    };
    const r = findAlternatives({
      original: drink,
      catalogue: [
        cat("ml", [{ nutrientId: "total_sugars", declaredValue: "6", basis: "per_100ml", servingUnit: "ml" }], { category: "juices", netUnit: "ml", servingUnit: "ml" }),
        cat("g", [{ nutrientId: "total_sugars", declaredValue: "2", basis: "per_100g" }], { category: "juices" }),
      ],
      goal: "total_sugars",
      portion: { value: "200", unit: "ml" },
      today,
    });
    if (r.status !== "ok") throw new Error("expected ok");
    expect(r.candidates.map((c) => c.product.id)).toEqual(["ml"]);
    expect(r.rejected).toContainEqual({ id: "g", reason: "basis_mismatch" });
  });
  it("sodium in g vs mg is not compared (unit_mismatch)", () => {
    const r = findAlternatives({
      original,
      catalogue: [cat("gs", [{ nutrientId: "sodium", declaredValue: "0.1", declaredUnit: "g" }])],
      goal: "sodium",
      portion: { value: "30", unit: "g" },
      today,
    });
    expect(r.status).toBe("none");
    expect(r.rejected[0].reason).toBe("unit_mismatch");
  });
  it("category must match exactly (different and case-variant categories rejected)", () => {
    const r = q([cat("c1", [{ nutrientId: "total_sugars", declaredValue: "5" }], { category: "namkeen" }), cat("c2", [{ nutrientId: "total_sugars", declaredValue: "5" }], { category: "Biscuits" })]);
    expect(r.status).toBe("none");
    expect(r.rejected.map((x) => x.reason)).toEqual(["category", "category"]);
  });
  it("community (OFF) candidates never outrank curated ones and are never treated as verified", () => {
    const r = q([off("o1", [{ nutrientId: "total_sugars", declaredValue: "1" }]), cat("c", [{ nutrientId: "total_sugars", declaredValue: "15" }])]);
    if (r.status !== "ok") throw new Error("expected ok");
    expect(r.candidates.map((c) => [c.product.id, c.group])).toEqual([
      ["c", "curated"],
      ["o1", "community"],
    ]);
  });
  it("a record claiming community status but holding non-OFF values is excluded", () => {
    const mixed = cat("x", [{ nutrientId: "total_sugars", declaredValue: "1" }], { evidenceStatus: "external_community" });
    expect(q([mixed]).rejected[0].reason).toBe("E8_evidence");
  });
  it("incomplete community record (goal missing) is excluded, never zero", () => {
    const r = q([off("o2", [{ nutrientId: "total_sugars", declaredValue: null, unavailableReason: "not_declared" }])]);
    expect(r.status).toBe("none");
    expect(r.rejected[0].reason).toBe("E3_goal_not_declared");
  });
});

import { availableGoals } from "./alternatives";
describe("availableGoals", () => {
  it("offers only goals the original can calculate", () => {
    const n = [
      rec({ nutrientId: "total_sugars", declaredValue: "10", basis: "per_100g" }),
      rec({ nutrientId: "sodium", declaredValue: null, unavailableReason: "not_readable", extractionState: "not_readable" }),
      rec({ nutrientId: "protein", declaredValue: "5", basis: "per_100g", extractionState: "needs_review" }),
    ];
    expect(availableGoals(n)).toEqual(["total_sugars"]);
  });
});

describe("comparability and identity gates", () => {
  const low = [{ nutrientId: "total_sugars" as const, declaredValue: "5" }];
  it("unrelated food group and preparation mismatch are rejected with their reason", () => {
    const chips = cat("N", low, { categoryTags: ["en:chips"] });
    expect(q([chips]).rejected).toEqual([{ id: "N", reason: "not_comparable" }]);
    const r = findAlternatives({
      original: { ...original, categoryTags: ["en:beverages", "en:ready-to-drink-beverages"] },
      catalogue: [cat("M", low, { categoryTags: ["en:beverages", "en:beverage-preparations"] })],
      goal: "total_sugars",
      portion: { value: "30", unit: "g" },
      today,
    });
    expect(r.rejected).toEqual([{ id: "M", reason: "preparation_differs" }]);
  });
  it("an unidentified original asks for confirmation instead of suggesting anything", () => {
    const r = findAlternatives({ original: { ...original, brand: null }, catalogue: [cat("P", low)], goal: "total_sugars", portion: { value: "30", unit: "g" } });
    expect(r).toMatchObject({ status: "none", needsIdentity: true });
  });
  it("fibre is a higher-is-wanted goal: more fibre is never reported as a trade-off", () => {
    const o = { ...original, nutrients: [...original.nutrients, rec({ nutrientId: "fibre", declaredValue: "2", basis: "per_100g" })] };
    const more = cat("Q", [{ nutrientId: "fibre", declaredValue: "8" }, { nutrientId: "total_sugars", declaredValue: "20" }]);
    const r = findAlternatives({ original: o, catalogue: [more], goal: "fibre", portion: { value: "30", unit: "g" }, today });
    if (r.status !== "ok") throw new Error("expected ok");
    expect(r.candidates[0].tradeOffs.map((x) => x.nutrientId)).not.toContain("fibre");
    expect(q([more], { original: o }).status).toBe("ok");
  });
});
