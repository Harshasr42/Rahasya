import { describe, expect, it } from "vitest";
import { checkClaims, claimCitation, claimId } from "./claims";
import { rec } from "./testkit";
import type { Basis, NutrientId, NutrientRecord } from "@/types/nutrition";

function label(values: Partial<Record<NutrientId, string>>, basis: Basis = "per_100g", unit: Partial<Record<NutrientId, "g" | "mg" | "kcal">> = {}, serving?: { qty: string; unit: "g" | "ml" }): NutrientRecord[] {
  return Object.entries(values).map(([id, v]) =>
    rec({
      nutrientId: id as NutrientId,
      declaredValue: v,
      declaredUnit: unit[id as NutrientId] ?? (id === "energy" ? "kcal" : "g"),
      basis,
      servingQty: serving?.qty ?? null,
      servingUnit: serving?.unit ?? null,
    }),
  );
}
const one = (claim: string, rows: NutrientRecord[], ingredients?: string | null) => checkClaims([claim], rows, ingredients)[0];

describe("claimId — Schedule II synonyms", () => {
  it.each([
    ["Sugar free", "sugars_free"],
    ["Zero sugar", "sugars_free"],
    ["0 g sugar", "sugars_free"],
    ["Low fat", "fat_low"],
    ["Lite — low in fat", "fat_low"],
    ["Zero trans fat", "trans_fat_free"],
    ["0g Trans Fat", "trans_fat_free"],
    ["Low saturated fat", "saturated_fat_low"],
    ["Cholesterol free", "cholesterol_free"],
    ["Very low sodium", "sodium_very_low"],
    ["Low sodium", "sodium_low"],
    ["High fibre", "fibre_high"],
    ["Rich in fiber", "fibre_high"],
    ["Source of fibre", "fibre_source"],
    ["Low calorie", "energy_low"],
    ["No added sugar", "no_added_sugar"],
    ["No sugar added", "no_added_sugar"],
    ["No added salt", "no_added_salt"],
  ])("%s → %s", (text, id) => expect(claimId(text)).toBe(id));
  it("comparative claims need a reference food", () => expect(claimId("30% less sugar")).toBe("comparative"));
  it("claims with no nutrient condition are unknown", () => {
    expect(claimId("Gluten free")).toBeNull();
    expect(claimId("Natural")).toBeNull();
    expect(claimId("Light")).toBeNull();
  });
});

describe("Schedule I conditions against the label's own table", () => {
  it("sugar free: 0.5 g / 100 g meets 'not more than 0.5 g'", () => expect(one("Sugar free", label({ total_sugars: "0.5" })).state).toBe("consistent"));
  it("sugar free: 3 g / 100 g does not match, with the printed value and the limit", () => {
    const r = one("Sugar free", label({ total_sugars: "3" }));
    expect(r.state).toBe("does_not_match_label");
    expect(r.detail).toMatchObject({ value: "3 g", limit: "0.5 g", base: "100 g" });
    expect(r.cite).toContain("Sugars — Free");
  });
  it("low sugar uses 5 g for solids and 2.5 g for liquids", () => {
    expect(one("Low sugar", label({ total_sugars: "5" })).state).toBe("consistent");
    expect(one("Low sugar", label({ total_sugars: "5" }, "per_100ml")).state).toBe("does_not_match_label");
    expect(one("Low sugar", label({ total_sugars: "2.5" }, "per_100ml")).state).toBe("consistent");
  });
  it("low fat: 3 g solids / 1.5 g liquids", () => {
    expect(one("Low fat", label({ total_fat: "3.2" })).state).toBe("does_not_match_label");
    expect(one("Low fat", label({ total_fat: "1.5" }, "per_100ml")).state).toBe("consistent");
  });
  it("trans fat free: < 0.2 g; 0.2–1 g might be an edible oil, so cannot check; ≥ 1 g does not match", () => {
    expect(one("Zero trans fat", label({ trans_fat: "0.1" })).state).toBe("consistent");
    expect(one("Zero trans fat", label({ trans_fat: "0.2" }))).toMatchObject({ state: "cannot_check", reason: "maybe_oil" });
    expect(one("Zero trans fat", label({ trans_fat: "1.2" })).state).toBe("does_not_match_label");
  });
  it("sodium in mg is converted (low = 0.12 g)", () => {
    expect(one("Low sodium", label({ sodium: "120" }, "per_100g", { sodium: "mg" })).state).toBe("consistent");
    expect(one("Low sodium", label({ sodium: "450" }, "per_100g", { sodium: "mg" })).state).toBe("does_not_match_label");
  });
  it("cholesterol free needs cholesterol, saturated fat and ≤ 10 % energy from saturated fat", () => {
    expect(one("Cholesterol free", label({ cholesterol: "0", saturated_fat: "1", energy: "400" }, "per_100g", { cholesterol: "mg" })).state).toBe("consistent");
    // Cholesterol free but 8 g saturated fat per 100 g: the Schedule I saturated-fat part fails.
    const r = one("Cholesterol free", label({ cholesterol: "0", saturated_fat: "8", energy: "500" }, "per_100g", { cholesterol: "mg" }));
    expect(r.state).toBe("does_not_match_label");
    expect(r.detail?.nutrient).toBe("saturated_fat");
    expect(one("Cholesterol free", label({ cholesterol: "0" }, "per_100g", { cholesterol: "mg" }))).toMatchObject({ state: "cannot_check", reason: "not_declared" });
  });
  it("saturated fat low fails on the 10 % energy share alone", () => {
    // 1.4 g × 9 = 12.6 kcal of 100 kcal = 12.6 %.
    const r = one("Low saturated fat", label({ saturated_fat: "1.4", energy: "100" }));
    expect(r.state).toBe("does_not_match_label");
    expect(r.detail).toMatchObject({ nutrient: "saturated_fat_energy", value: "12.6 %", limit: "10 %" });
  });
  it("high fibre may be met per 100 kcal", () => {
    expect(one("High fibre", label({ fibre: "4", energy: "120" })).state).toBe("consistent"); // 3.3 g / 100 kcal
    expect(one("High fibre", label({ fibre: "4", energy: "400" })).state).toBe("does_not_match_label");
    expect(one("High fibre", label({ fibre: "4" }))).toMatchObject({ state: "cannot_check", reason: "no_energy" });
  });
  it("energy free has no condition for solids", () => expect(one("Calorie free", label({ energy: "2" }))).toMatchObject({ state: "cannot_check", reason: "no_condition" }));
  it("per-serving tables are scaled to 100 g", () => {
    // 30 g serving with 2 g sugars = 6.7 g / 100 g → not low sugar.
    expect(one("Low sugar", label({ total_sugars: "2" }, "per_serving", {}, { qty: "30", unit: "g" })).state).toBe("does_not_match_label");
  });
  it("undeclared nutrient or no table → cannot check", () => {
    expect(one("Sugar free", label({ total_fat: "1" }))).toMatchObject({ state: "cannot_check", reason: "not_declared" });
    expect(one("Sugar free", [])).toMatchObject({ state: "cannot_check", reason: "no_basis" });
  });
  it("unknown and comparative claims are never judged", () => {
    expect(checkClaims(["Gluten free", "25% less fat"], label({ total_fat: "20" })).map((r) => r.reason)).toEqual(["unknown_claim", "comparative"]);
  });
});

describe("non-addition claims (regulation 6)", () => {
  it("no added sugar: a sugar name in the ingredients does not match", () => {
    const r = one("No added sugar", [], "Whole wheat flour, jaggery (12%), salt");
    expect(r.state).toBe("does_not_match_label");
    expect(r.detail?.words).toContain("jaggery");
  });
  it("no added sugar: maltodextrin and a may-contain line are not counted", () => {
    expect(one("No added sugar", [], "Oats, maltodextrin, almonds. May contain traces of milk sugar").state).toBe("consistent");
  });
  it("no added sugar: declared added sugars above 0 do not match", () => {
    expect(one("No added sugar", label({ added_sugars: "4" }), "Oats, almonds").state).toBe("does_not_match_label");
  });
  it("no added salt: salt, any sodium salt or a sauce in the list does not match", () => {
    expect(one("No added salt", [], "Potato, edible oil, salt").state).toBe("does_not_match_label");
    expect(one("No added salt", [], "Rice flour, raising agent (INS 500(ii))").detail?.words).toContain("INS 500");
    expect(one("No added salt", [], "Corn, soya sauce, spices").state).toBe("does_not_match_label");
    expect(one("No added salt", [], "Roasted peanuts, edible oil").state).toBe("consistent");
  });
  it("no ingredient list → cannot check", () => expect(one("No added salt", [], null)).toMatchObject({ state: "cannot_check", reason: "no_ingredients" }));
});

describe("claimCitation", () => {
  it("names the regulation and the Schedule I row, or regulation 6", () => {
    expect(claimCitation("Schedule I, 2, Fat — Low")).toBe("FSSAI (Advertising and Claims) Regulations, 2018, Schedule I, 2, Fat — Low");
    expect(claimCitation("reg6_1")).toBe("FSSAI (Advertising and Claims) Regulations, 2018, regulation 6(1)");
    expect(claimCitation(undefined)).toBeNull();
  });
});
