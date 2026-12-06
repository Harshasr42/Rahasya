import Decimal from "decimal.js";
import { describe, expect, it } from "vitest";
import { assessComparability } from "./comparability";
import { compareNutrient, evaluateProfiles, type Profile } from "./multiNutrient";
import { assess, rankEligible, type AssessInput } from "./recommendation";

const D = (s: string) => new Decimal(s);
const P = (o: Record<string, string | null>): Profile => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, v === null ? null : D(v)]));
const direct = assessComparability(["en:cereals", "en:breakfast-cereals"], ["en:cereals", "en:breakfast-cereals"]);
const mkInput = (orig: Profile, alt: Profile, over: Partial<AssessInput> = {}): AssessInput => ({
  comparability: direct, originalValidation: "PARTIALLY_VERIFIED", candidateValidation: "PARTIALLY_VERIFIED",
  candidateIdentityComplete: true, marketMismatch: false, sameBasis: true, evaluation: evaluateProfiles(orig, alt), ...over,
});
const O = { total_sugars: "30", sodium: "0.5", saturated_fat: "2", energy: "400", protein: "8", fibre: "3" };

describe("comparability", () => {
  it("oats vs soft drink is NOT_COMPARABLE", () => expect(assessComparability(["en:cereals", "en:oat-flakes"], ["en:beverages", "en:carbonated-drinks"]).status).toBe("NOT_COMPARABLE"));
  it("two breakfast cereals are directly comparable", () => expect(direct.status).toBe("DIRECTLY_COMPARABLE"));
  it("same group but a different leaf is conditional", () => expect(assessComparability(["en:beverages", "en:fruit-juices"], ["en:beverages", "en:sodas"]).status).toBe("CONDITIONALLY_COMPARABLE"));
  it("a candidate that is also a meal is conditional and says why", () => {
    const r = assessComparability(["en:beverages", "en:malted-drinks"], ["en:beverages", "en:malted-drinks", "en:dhokla"]);
    expect(r.status).toBe("CONDITIONALLY_COMPARABLE");
    expect(r.differences).toContain("candidate_also_meal");
  });
  it("no category data is INSUFFICIENT_CLASSIFICATION_DATA, never invented", () => expect(assessComparability([], ["en:cereals"]).status).toBe("INSUFFICIENT_CLASSIFICATION_DATA"));
});

describe("multi-nutrient states", () => {
  it("missing is UNKNOWN, not zero", () => expect(compareNutrient("fibre", D("3"), null).state).toBe("UNKNOWN"));
  it("negligible differences are SIMILAR", () => expect(compareNutrient("total_sugars", D("30"), D("30.5")).state).toBe("SIMILAR"));
  it("direction depends on the nutrient", () => {
    expect(compareNutrient("protein", D("8"), D("12")).state).toBe("IMPROVED");
    expect(compareNutrient("sodium", D("0.5"), D("2.1")).state).toBe("WORSENED");
  });
  it("carbohydrate has no direction", () => expect(compareNutrient("carbohydrate", D("50"), D("60")).state).toBe("NOT_APPLICABLE"));
});

describe("recommendation classes", () => {
  it("clean improvement = VERIFIED_BETTER", () => expect(assess(mkInput(P(O), P({ ...O, total_sugars: "10" }))).class).toBe("VERIFIED_BETTER_NUTRITIONAL_OPTION"));
  it("lower sugar but much higher sodium = MIXED", () => expect(assess(mkInput(P(O), P({ ...O, total_sugars: "3.6", sodium: "2.1" }))).class).toBe("MIXED_NUTRITIONAL_TRADE_OFF"));
  it("more protein cannot offset significantly higher sodium", () => expect(assess(mkInput(P(O), P({ ...O, protein: "20", sodium: "1.5" }))).class).toBe("MIXED_NUTRITIONAL_TRADE_OFF"));
  it("lower calories but higher saturated fat = MIXED", () => expect(assess(mkInput(P(O), P({ ...O, energy: "300", saturated_fat: "6" }))).class).toBe("MIXED_NUTRITIONAL_TRADE_OFF"));
  it("worse across the board = NUTRITIONALLY_LESS_FAVOURABLE", () => expect(assess(mkInput(P(O), P({ ...O, total_sugars: "40", sodium: "1", saturated_fat: "5" }))).class).toBe("NUTRITIONALLY_LESS_FAVOURABLE"));
  it("negligible differences = NO_CLEAR_ADVANTAGE", () => expect(assess(mkInput(P(O), P({ ...O, total_sugars: "30.4" }))).class).toBe("NO_CLEAR_NUTRITIONAL_ADVANTAGE"));
  it("not comparable products are never recommended, however good the numbers", () => {
    const nc = assessComparability(["en:cereals"], ["en:beverages"]);
    expect(assess(mkInput(P(O), P({ ...O, total_sugars: "1" }), { comparability: nc })).class).toBe("NOT_COMPARABLE");
  });
  it("conditionally comparable never reaches VERIFIED_BETTER", () => {
    const cc = assessComparability(["en:beverages", "en:fruit-juices"], ["en:beverages", "en:sodas"]);
    expect(assess(mkInput(P(O), P({ ...O, total_sugars: "10" }), { comparability: cc })).class).toBe("NO_CLEAR_NUTRITIONAL_ADVANTAGE");
  });
  it("candidate missing sodium while the original declares it = INSUFFICIENT", () => {
    const a = assess(mkInput(P(O), P({ ...O, sodium: null, total_sugars: "10" })));
    expect(a.class).toBe("INSUFFICIENT_VERIFIED_DATA");
    expect(a.reasons).toContain("missing_sodium");
  });
  it("unverified candidate, uncertain identity or market mismatch block a verified recommendation", () => {
    const alt = P({ ...O, total_sugars: "10" });
    expect(assess(mkInput(P(O), alt, { candidateValidation: "UNVERIFIED" })).class).toBe("INSUFFICIENT_VERIFIED_DATA");
    expect(assess(mkInput(P(O), alt, { candidateIdentityComplete: false })).class).toBe("INSUFFICIENT_VERIFIED_DATA");
    expect(assess(mkInput(P(O), alt, { marketMismatch: true })).class).toBe("INSUFFICIENT_VERIFIED_DATA");
    expect(assess(mkInput(P(O), alt, { sameBasis: false })).class).toBe("INSUFFICIENT_VERIFIED_DATA");
  });
  it("ranks only eligible candidates, transparently; no forced winner", () => {
    const a = (alt: Record<string, string>) => ({ assessment: assess(mkInput(P(O), P({ ...O, ...alt }))) });
    const good = a({ total_sugars: "10" });
    const better = a({ total_sugars: "5", saturated_fat: "1" });
    const mixed = a({ total_sugars: "3", sodium: "2" });
    const r = rankEligible([mixed, good, better]);
    expect(r.ranked).toEqual([better, good]);
    expect(r.others.MIXED_NUTRITIONAL_TRADE_OFF).toEqual([mixed]);
    expect(rankEligible([mixed]).ranked).toEqual([]);
  });
});
