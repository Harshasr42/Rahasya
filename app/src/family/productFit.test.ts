import { describe, expect, it } from "vitest";
import { memberFit, productFit, type FitProduct } from "./productFit";
import { TRACKED, type Member, type TrackedNutrient } from "./model";
import type { DayTotal } from "./totals";

type M = Parameters<typeof memberFit>[1];
const member = (over: Partial<M> = {}): M => ({ id: "m1", name: "Appa", ageBand: "adult", diet: "unspecified", allergens: [], references: [], ...over });
const amounts = (v: Partial<Record<TrackedNutrient, string>> = {}) =>
  Object.fromEntries(TRACKED.map((id) => [id, { value: v[id] ?? null, formula: null }])) as FitProduct["amounts"];
const product = (over: Partial<FitProduct> = {}): FitProduct => ({ ingredients: "Rice flour, sugar, salt", sanity: { state: "consistent" }, amounts: amounts({ sodium: "0.4" }), ...over });
const today = (v: Partial<Record<TrackedNutrient, string>>) =>
  Object.fromEntries(TRACKED.map((id) => [id, { value: v[id] ?? null, complete: true, entries: v[id] ? 1 : 0, missing: 0, knownPart: v[id] ?? null } satisfies DayTotal])) as Record<TrackedNutrient, DayTotal>;

describe("productFit — Avoid", () => {
  it("member's allergen is in the ingredient list", () => {
    const f = memberFit(product({ ingredients: "Wheat flour, milk solids" }), member({ allergens: ["milk"] }));
    expect(f.state).toBe("avoid");
    expect(f.reasons[0]).toMatchObject({ kind: "allergen", group: "milk", state: "present" });
    expect((f.reasons[0] as { evidence: string[] }).evidence).toContain("milk solids");
  });
  it("may-contain statement for the member's allergen", () => {
    const f = memberFit(product({ ingredients: "Rice, sugar. May contain peanut." }), member({ allergens: ["peanut"] }));
    expect(f).toMatchObject({ state: "avoid", reasons: [{ kind: "allergen", state: "may_contain" }] });
  });
  it("source allergen tag counts even without an ingredient list", () => {
    expect(memberFit(product({ ingredients: null, allergenTags: ["en:milk"] }), member({ allergens: ["milk"] })).state).toBe("avoid");
  });
  it("diet does not fit (veg member, gelatin)", () => {
    const f = memberFit(product({ ingredients: "Sugar, gelatine" }), member({ diet: "veg" }));
    expect(f.reasons[0]).toMatchObject({ kind: "diet", diet: "veg", evidence: ["gelatine"] });
    expect(f.state).toBe("avoid");
  });
  it("avoid outranks every check reason", () => {
    const f = memberFit(product({ ingredients: "Milk solids", sanity: { state: "suspicious" } }), member({ allergens: ["milk"] }));
    expect(f.state).toBe("avoid");
    expect(f.reasons.map((r) => r.kind)).toEqual(["allergen", "label_inconsistent"]);
  });
});

describe("productFit — Check", () => {
  it("allergy but no ingredient list → check, never fits", () => {
    const f = memberFit(product({ ingredients: null }), member({ allergens: ["milk"] }));
    expect(f).toMatchObject({ state: "check", reasons: [{ kind: "no_ingredients", about: "allergen" }] });
  });
  it("diet but no ingredient list", () => {
    expect(memberFit(product({ ingredients: "" }), member({ diet: "jain" })).reasons).toEqual([{ kind: "no_ingredients", about: "diet" }]);
  });
  it("diet may-contain → check", () => {
    expect(memberFit(product({ ingredients: "Cocoa, sugar. May contain milk." }), member({ diet: "vegan" })).state).toBe("check");
  });
  it("label contradicts itself", () => {
    expect(memberFit(product({ sanity: { state: "suspicious" } }), member()).reasons).toEqual([{ kind: "label_inconsistent" }]);
  });
  it("today so far + this portion goes over the WHO sodium limit (adult)", () => {
    const f = memberFit(product(), member(), today({ sodium: "1.7" }));
    expect(f.state).toBe("check");
    expect(f.reasons[0]).toMatchObject({ kind: "over_limit", nutrientId: "sodium", today: "1.7", portion: "0.4", total: "2.1", ref: { value: "2", label: "who" } });
  });
  it("within the limit → fits", () => {
    expect(memberFit(product(), member(), today({ sodium: "1.1" })).state).toBe("fits");
  });
  it("the member's own limit wins and is used", () => {
    const f = memberFit(product({ amounts: amounts({ added_sugars: "12" }) }), member({ references: [{ nutrientId: "added_sugars", type: "personal_limit", value: "10", origin: "self", setAt: "2026-12-01" }] }));
    expect(f.reasons.find((r) => r.kind === "over_limit")).toMatchObject({ nutrientId: "added_sugars", ref: { label: "your_limit", value: "10" } });
  });
  it("a target to reach (protein) is never treated as a limit", () => {
    const f = memberFit(product({ amounts: amounts({ sodium: "0.1", protein: "80" }) }), member({ references: [{ nutrientId: "protein", type: "recommended_intake", value: "50", origin: "self", setAt: "2026-12-01" }] }));
    expect(f.state).toBe("fits");
  });
  it("limit nutrient not declared on the label → check, never counted as 0", () => {
    const f = memberFit(product({ amounts: amounts({}) }), member());
    expect(f).toMatchObject({ state: "check", reasons: [{ kind: "not_declared", nutrientId: "sodium" }] });
  });
});

describe("productFit — Fits and members without references", () => {
  it("nothing found → fits with no reasons", () => {
    expect(memberFit(product(), member({ allergens: ["peanut"], diet: "veg" }))).toEqual({ memberId: "m1", name: "Appa", state: "fits", reasons: [] });
  });
  it("a child never gets the adult WHO sodium value", () => {
    const f = memberFit(product({ amounts: amounts({ sodium: "3" }) }), member({ ageBand: "child_4_8" }));
    expect(f.state).toBe("fits");
  });
  it("a child with an allergy is still protected", () => {
    expect(memberFit(product({ ingredients: "Peanuts, jaggery" }), member({ ageBand: "child_1_3", allergens: ["peanut"] })).state).toBe("avoid");
  });
  it("unknown age, no references → no limit reasons", () => {
    expect(memberFit(product({ amounts: amounts({}) }), member({ ageBand: "unknown" })).reasons).toEqual([]);
  });
});

describe("productFit — every member", () => {
  it("one result per member, in order, with each member's own day", () => {
    const fam: Pick<Member, "id" | "name" | "ageBand" | "diet" | "allergens" | "references">[] = [member(), member({ id: "m2", name: "Ravi", ageBand: "child_9_13", allergens: ["milk"] })];
    const r = productFit(product({ ingredients: "Rice, ghee" }), fam, (id) => today(id === "m1" ? { sodium: "1.8" } : {}));
    expect(r.map((x) => [x.name, x.state])).toEqual([["Appa", "check"], ["Ravi", "avoid"]]);
  });
});
