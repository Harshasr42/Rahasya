import { describe, expect, it } from "vitest";
import { assessmentNutrients, compareNutrient, summarise, verifyLabel, type VerifySide } from "./labelVerify";
import { rec } from "./testkit";
import { mapProductV36 } from "@/lib/off/mapper";
import boost from "@/lib/__fixtures__/off-v3.6-product-boost.json";
import type { NutrientRecord } from "@/types/nutrition";

// Database side: the REAL recorded Open Food Facts Boost record through the project's strict mapper.
const m = mapProductV36((boost as { body: unknown }).body, "2026-12-05T22:00:00Z");
if (m.kind === "unrecognised_schema" || !m.data) throw new Error("fixture");
const DB: VerifySide = { product: m.data.product, nutrients: m.data.nutrients, ingredients: m.data.ingredients, allergenTags: m.data.allergenTags };
const dbVal = (id: string) => DB.nutrients.find((n) => n.nutrientId === id && n.declaredValue !== null)!;
// Packet side: a photo record per 100 g (awaiting confirmation, as the reader returns it).
const photo = (over: Partial<NutrientRecord>) => rec({ basis: "per_100g", servingQty: null, servingUnit: null, extractionState: "awaiting_confirmation", evidenceStatus: "extracted_from_package_photo", ...over });
const copyOf = (id: string, value?: string) => {
  const d = dbVal(id);
  return photo({ nutrientId: d.nutrientId, declaredValue: value ?? d.declaredValue, declaredUnit: d.declaredUnit, basis: d.basis });
};

describe("compareNutrient (per-field tolerances)", () => {
  it("same value on the packet → VERIFIED", () => expect(compareNutrient("total_sugars", dbVal("total_sugars"), copyOf("total_sugars")).status).toBe("VERIFIED"));
  it("small gap → NEEDS_REVIEW; large gap → USER_VERIFICATION_REQUIRED (sugar)", () => {
    const d = rec({ basis: "per_100g", servingQty: null, servingUnit: null, declaredValue: "32" });
    expect(compareNutrient("total_sugars", d, photo({ declaredValue: "31.8" })).status).toBe("VERIFIED");
    expect(compareNutrient("total_sugars", d, photo({ declaredValue: "28" })).status).toBe("NEEDS_REVIEW");
    expect(compareNutrient("total_sugars", d, photo({ declaredValue: "20" })).status).toBe("USER_VERIFICATION_REQUIRED");
  });
  it("sodium in mg vs g is converted before comparing; 450 vs 510 mg is a conflict", () => {
    const d = rec({ nutrientId: "sodium", basis: "per_100g", servingQty: null, servingUnit: null, declaredValue: "0.45", declaredUnit: "g" });
    expect(compareNutrient("sodium", d, photo({ nutrientId: "sodium", declaredValue: "450", declaredUnit: "mg" })).status).toBe("VERIFIED");
    expect(compareNutrient("sodium", d, photo({ nutrientId: "sodium", declaredValue: "510", declaredUnit: "mg" })).status).toBe("NEEDS_REVIEW");
    expect(compareNutrient("sodium", d, photo({ nutrientId: "sodium", declaredValue: "700", declaredUnit: "mg" })).status).toBe("USER_VERIFICATION_REQUIRED");
  });
  it("a per-serving packet value is converted to per 100 g using the serving size", () => {
    const d = rec({ basis: "per_100g", servingQty: null, servingUnit: null, declaredValue: "40" });
    expect(compareNutrient("total_sugars", d, photo({ basis: "per_serving", servingQty: "25", servingUnit: "g", declaredValue: "10" })).status).toBe("VERIFIED");
    expect(compareNutrient("total_sugars", d, photo({ basis: "per_serving", servingQty: null, servingUnit: null, declaredValue: "10" })).reasons).toContain("different_basis");
  });
  it("kJ vs kcal energy is converted", () => {
    const d = rec({ nutrientId: "energy", basis: "per_100g", servingQty: null, servingUnit: null, declaredValue: "400", declaredUnit: "kcal" });
    expect(compareNutrient("energy", d, photo({ nutrientId: "energy", declaredValue: "1674", declaredUnit: "kJ" })).status).toBe("VERIFIED");
  });
  it("missing is NOT_AVAILABLE, never 0", () => {
    const r = compareNutrient("trans_fat", rec({ basis: "per_100g", declaredValue: "0.1" }), undefined);
    expect([r.status, r.reasons[0], r.label]).toEqual(["NOT_AVAILABLE", "missing_on_packet", null]);
  });
  it("an unclear photo value is never VERIFIED", () => {
    const r = compareNutrient("total_sugars", dbVal("total_sugars"), { ...copyOf("total_sugars"), extractionState: "needs_review" });
    expect(r.status).toBe("NEEDS_REVIEW");
    expect(r.reasons).toContain("photo_unclear");
  });
});

describe("verifyLabel (whole product)", () => {
  it("one mismatching field does not flag the rest", () => {
    const label: VerifySide = { product: { ...DB.product }, nutrients: DB.nutrients.filter((n) => n.declaredValue !== null).map((n) => (n.nutrientId === "total_sugars" ? copyOf("total_sugars", String(Number(n.declaredValue) * 2)) : copyOf(n.nutrientId))) };
    const rs = verifyLabel(DB, label);
    const flagged = rs.filter((r) => r.kind === "nutrient" && r.status !== "VERIFIED" && r.status !== "NOT_AVAILABLE");
    expect(flagged.map((r) => r.field)).toEqual(["total_sugars"]);
    expect(rs.find((r) => r.field === "name")?.status).toBe("VERIFIED");
    expect(summarise(rs).required).toBe(1);
  });
  it("a different variant is a conflict, a different pack size only a review", () => {
    const rs = verifyLabel(DB, { product: { ...DB.product, variant: "Vanilla", netQty: "1000" }, nutrients: [] });
    if (DB.product.variant) expect(rs.find((r) => r.field === "variant")?.status).toBe("USER_VERIFICATION_REQUIRED");
    if (DB.product.netQty) expect(rs.find((r) => r.field === "netQty")?.status).toBe("NEEDS_REVIEW");
  });
  it("an allergen on the packet that the database lacks is flagged, never dropped", () => {
    const rs = verifyLabel({ ...DB, allergenTags: ["en:milk"] }, { product: DB.product, nutrients: [], allergenTags: ["en:milk", "en:soybeans"] });
    expect(rs.find((r) => r.field === "allergens")).toMatchObject({ status: "USER_VERIFICATION_REQUIRED", reasons: ["new_on_packet:en:soybeans"] });
  });
  it("ingredients the photo did not read are NOT_AVAILABLE (not verified)", () => {
    expect(verifyLabel(DB, { product: DB.product, nutrients: [] }).find((r) => r.field === "ingredients")?.status).toBe("NOT_AVAILABLE");
  });
});

describe("assessmentNutrients (both sources preserved)", () => {
  const d = rec({ basis: "per_100g", servingQty: null, servingUnit: null, declaredValue: "32", source: "open_food_facts", extractionState: "external_record", evidenceStatus: "external_community" });
  const l = photo({ declaredValue: "20" });
  const rs = [compareNutrient("total_sugars", d, l)];
  it("an unresolved conflict is held back from the maths", () => expect(assessmentNutrients(rs, [d], [l], {})[0].extractionState).toBe("needs_review"));
  it("the user's choice decides which source is used; the other is untouched", () => {
    expect(assessmentNutrients(rs, [d], [l], { total_sugars: "packet" })[0]).toBe(l);
    expect(assessmentNutrients(rs, [d], [l], { total_sugars: "database" })[0]).toBe(d);
    expect(d.declaredValue).toBe("32");
  });
});
