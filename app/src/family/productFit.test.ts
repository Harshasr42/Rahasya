import { describe, expect, it } from "vitest";
import { limitLines, memberFit, productFit, type FitProduct } from "./productFit";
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

describe("words that are not from this very label (web, another pack, one person)", () => {
  it("may warn, but never say nothing was found, whoever asks", () => {
    expect(memberFit(product({ clears: false, ingredients: "Wheat flour, milk solids" }), member({ allergens: ["milk"] })).state).toBe("avoid");
    for (const m of [member({ allergens: ["milk"] }), member({ diet: "jain" }), member()]) expect(memberFit(product({ clears: false }), m)).toMatchObject({ state: "check", reasons: [{ kind: "not_this_label" }] });
  });
  it("an estimate is never held against a member's limit", () => {
    const m = member({ references: [{ nutrientId: "sodium", type: "personal_limit", value: "0.1", label: "your_limit" }] as never });
    const over = (estimated: boolean) => memberFit(product({ estimated }), m).reasons.some((r) => r.kind === "over_limit");
    expect([over(false), over(true)]).toEqual([true, false]);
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

describe("productFit — child flags (F3, always Check)", () => {
  const kid = (over: Partial<M> = {}) => member({ name: "Pari", ageBand: "child_4_8", age: 6, ...over });
  const toddler = (over: Partial<M> = {}) => member({ name: "Chinnu", ageBand: "child_1_3", age: 1, ...over });
  const flags = (f: ReturnType<typeof memberFit>) => f.reasons.filter((r) => r.kind === "child").map((r) => (r as { flag: string }).flag);

  it("adults get no child flags", () => {
    expect(flags(memberFit(product({ ingredients: "Water, caffeine, acesulfame potassium. Not recommended for children." }), member()))).toEqual([]);
  });
  it("the label's own 'not recommended for children' words, quoted", () => {
    const f = memberFit(product({ ingredients: "Water, sugar, caffeine. Not recommended for children, pregnant or lactating women." }), kid());
    expect(f.state).toBe("check");
    expect(f.reasons[0]).toMatchObject({ kind: "child", flag: "label_warning" });
    expect((f.reasons[0] as { evidence: string[] }).evidence[0]).toMatch(/^Not recommended for children/);
    expect(flags(f)).toContain("caffeine");
  });
  it("'not recommended for infants' applies only under 1 year", () => {
    const text = "Noodles, salt, flavour enhancer (INS 621). Not recommended for infants below 12 months.";
    expect(flags(memberFit(product({ ingredients: text }), kid()))).toEqual([]);
    expect(flags(memberFit(product({ ingredients: text }), toddler({ age: 0 })))).toContain("label_warning");
  });
  it("acesulfame potassium (by name or INS 950) — FSSAI child statement sweetener", () => {
    expect(memberFit(product({ ingredients: "Water, acesulfame potassium" }), kid()).reasons[0]).toMatchObject({ kind: "child", flag: "sweetener", evidence: ["acesulfame potassium"] });
    expect(flags(memberFit(product({ ingredients: "Water, sweetener (INS 950)" }), kid()))).toEqual(["sweetener"]);
  });
  it("sucralose is not flagged for a child over 2 (FSSAI requires no child statement for it)", () => {
    expect(memberFit(product({ ingredients: "Water, sucralose" }), kid()).state).toBe("fits");
  });
  it("under 2: any non-sugar sweetener (WHO Rec 5c), named once", () => {
    const f = memberFit(product({ ingredients: "Water, sucralose (INS 955)" }), toddler());
    expect(flags(f)).toEqual(["under2_sweetener"]);
    expect((f.reasons[0] as { evidence: string[] }).evidence).toEqual(["sucralose", "INS 955"]);
  });
  it("under 2: added sugar from the list or the declared added sugars (WHO Rec 5a/b)", () => {
    expect(memberFit(product({ ingredients: "Rice flour, jaggery" }), toddler()).reasons[0]).toMatchObject({ flag: "under2_sugar", evidence: ["jaggery"] });
    expect(flags(memberFit(product({ ingredients: "Ragi flour", amounts: amounts({ added_sugars: "2" }) }), toddler()))).toEqual(["under2_sugar"]);
    expect(flags(memberFit(product({ ingredients: "Ragi flour, maltodextrin" }), toddler()))).toEqual([]);
  });
  it("age band 1–3 without a known age is never treated as under 2", () => {
    expect(flags(memberFit(product({ ingredients: "Rice flour, sugar" }), toddler({ age: null })))).toEqual([]);
  });
  it("allergen Avoid still outranks child flags", () => {
    const f = memberFit(product({ ingredients: "Milk solids, sugar" }), toddler({ allergens: ["milk"] }));
    expect(f.state).toBe("avoid");
    expect(f.reasons.map((r) => r.kind)).toEqual(["allergen", "child"]);
  });
});

describe("limitLines (F2) — today so far + this portion vs own cited reference", () => {
  it("adult sodium: WHO limit with its citation; today + portion = total", () => {
    const [l] = limitLines(member(), amounts({ sodium: "0.4" }), today({ sodium: "1.7" }));
    expect(l).toMatchObject({ nutrientId: "sodium", today: "1.7", portion: "0.4", total: "2.1", over: true, ref: { label: "who", value: "2" } });
    expect(l.ref.citation?.source).toMatch(/^WHO/);
  });
  it("nothing logged today: today is null, total = this portion", () => {
    expect(limitLines(member(), amounts({ sodium: "0.4" }))[0]).toMatchObject({ today: null, total: "0.4", over: false });
  });
  it("no reference → no line (a child band has no WHO sodium number here)", () => {
    expect(limitLines(member({ ageBand: "child_4_8" }), amounts({ sodium: "0.4" }))).toEqual([]);
  });
  it("not declared on the label → portion and total null, never 0, never over", () => {
    expect(limitLines(member(), amounts({}), today({ sodium: "1.9" }))[0]).toMatchObject({ portion: null, total: null, over: false, today: "1.9" });
  });
  it("a target is never 'over'", () => {
    const m = member({ references: [{ nutrientId: "protein", type: "recommended_intake", value: "50", origin: "self", setAt: "2026-12-01" }] });
    expect(limitLines(m, amounts({ protein: "60" })).find((l) => l.nutrientId === "protein")).toMatchObject({ total: "60", over: false });
  });
});
