import { describe, expect, it } from "vitest";
import { GATE, renderReport, scorePacket, summarize, type StoredCall } from "./score";
import { TruthFileZ, type TruthPacket } from "./truth";

const truth = (o: Partial<TruthPacket> = {}): TruthPacket => ({
  id: "biscuit-1",
  nutrients: [
    { nutrient_id: "energy", basis: "per_100g", value: "480", unit: "kcal" },
    { nutrient_id: "sodium", basis: "per_100g", value: "400", unit: "mg" },
    { nutrient_id: "total_fat", basis: "per_100g", value: "20", unit: "g" },
  ],
  allergens: { present: ["wheat_gluten", "milk"], may_contain: ["tree_nut"] },
  veg_mark: "green",
  claims: ["Low fat"],
  ...o,
});
const field = (nutrient_id: string, value: string | null, unit: string | null, basis = "per_100g", legible = true) => ({ nutrient_id, printed_name: nutrient_id, value, unit, basis, legible });
const read = (text: string | null, legible = true) => ({ text, legible });
const output = (fields: unknown[], ingredients = "Wheat flour, sugar, milk solids. May contain almonds.", claims = [{ text: "Low Fat!", legible: true }]) => ({
  image_quality: { nutrition_table_visible: true, readable: true, issues: [] },
  product: { name: null, brand: null, variant: null, net_qty: null, net_unit: null, serving_qty: null, serving_unit: null, pieces_per_serving: null, fssai_licence: null },
  fields,
  pack: { ingredients: read(ingredients), allergen_statement: read(null), may_contain_statement: read(null), veg_mark: "green", claims, best_before: read(null), mfg_date: read(null) },
});
const ok = (o: unknown): StoredCall => ({ id: "biscuit-1", ms: 1, ok: true, model: "m", output: o });
const perfect = () => output([field("energy", "480", "kcal"), field("sodium", "400.0", "mg"), field("total_fat", "20", "g")]);

describe("scorePacket", () => {
  it("a perfect read scores every row, allergen, claim and the veg mark", () => {
    const s = scorePacket(truth(), ok(perfect()));
    expect(s).toMatchObject({ status: "ok", core: { exact: 3, total: 3 }, wrong: [], missed: [], invented: [], allergens: { truth: 3, found: 3, missed: [] }, claims: { found: 1 }, vegMark: { read: "green" } });
  });
  it("separates wrong, missed and invented values", () => {
    const s = scorePacket(truth(), ok(output([field("energy", "48", "kcal"), field("sodium", "400", "g"), field("protein", "7", "g"), field("total_fat", "20", "g", "per_serving")])));
    expect(s.core.exact).toBe(0);
    expect(s.wrong).toEqual(["energy per_100g: 480 kcal (read 48)"]);
    expect(s.missed).toEqual(["sodium per_100g: 400 mg", "total_fat per_100g: 20 g"]);
    expect(s.invented).toEqual(["sodium per_100g: 400 g", "protein per_100g: 7 g", "total_fat per_serving: 20 g"]);
  });
  it("an illegible value is dropped by the app's mapping: missed, never invented", () => {
    const s = scorePacket(truth(), ok(output([field("energy", "480", "kcal", "per_100g", false), field("sodium", "400", "mg"), field("total_fat", "20", "g")])));
    expect(s).toMatchObject({ missed: ["energy per_100g: 480 kcal"], invented: [] });
  });
  it("a value with no column is never matched, and invented only if the nutrient/unit is not printed", () => {
    const s = scorePacket(truth(), ok(output([field("sodium", "400", "mg", null as unknown as string), field("fibre", "3", "g", null as unknown as string)])));
    expect(s.missed).toContain("sodium per_100g: 400 mg");
    expect(s.invented).toEqual(["fibre no column: 3 g"]);
  });
  it("retake, failed and invalid outputs miss everything and invent nothing", () => {
    const retake = { ...perfect(), image_quality: { nutrition_table_visible: false, readable: false, issues: [] } };
    expect(scorePacket(truth(), ok(retake))).toMatchObject({ status: "retake", core: { exact: 0 }, invented: [], allergens: { found: 0 } });
    expect(scorePacket(truth(), { id: "x", ms: 1, ok: false, reason: "timeout" }).status).toBe("failed");
    expect(scorePacket(truth(), ok({ fields: "nope" })).status).toBe("invalid_output");
  });
  it("allergens go through the app's pipeline: no ingredient list read → every group missed", () => {
    const s = scorePacket(truth(), ok(output(perfect().fields, null as unknown as string)));
    expect(s.allergens).toMatchObject({ found: 0, missed: ["wheat_gluten", "milk", "tree_nut"] });
  });
  it("reports allergens and claims the gold set does not have", () => {
    const s = scorePacket(truth({ allergens: { present: ["wheat_gluten"], may_contain: [] }, claims: [] }), ok(perfect()));
    expect(s.allergens.extra.sort()).toEqual(["milk", "tree_nut"]);
    expect(s.claims.extra).toEqual(["Low Fat!"]);
  });
});

describe("summarize and the release gate", () => {
  const many = (n: number, call: () => StoredCall) => Array.from({ length: n }, () => scorePacket(truth(), call()));
  it("passes only with ≥ 30 packets, no invented value, and both rates at the gate", () => {
    expect(summarize(many(30, () => ok(perfect()))).gate).toEqual({ packets: true, invented: true, coreExact: true, allergenRecall: true, pass: true });
    expect(summarize(many(GATE.minPackets - 1, () => ok(perfect()))).gate.pass).toBe(false);
  });
  it("one invented value fails the gate", () => {
    const scores = [...many(29, () => ok(perfect())), scorePacket(truth(), ok(output([...perfect().fields, field("protein", "7", "g")])))];
    const s = summarize(scores);
    expect(s).toMatchObject({ invented: 1, gate: { invented: false, coreExact: true, pass: false } });
  });
  it("core exact match below 95 % fails; at 95 % passes", () => {
    const misread = () => ok(output([field("energy", "48", "kcal"), field("sodium", "400", "mg"), field("total_fat", "20", "g")]));
    // 40 packets × 3 core rows = 120; 6 misses = 95.0 %
    expect(summarize([...many(34, () => ok(perfect())), ...many(6, misread)]).gate.coreExact).toBe(true);
    expect(summarize([...many(33, () => ok(perfect())), ...many(7, misread)]).gate.coreExact).toBe(false);
  });
  it("no allergens in the gold set → no evidence → the allergen gate fails", () => {
    const s = summarize(Array.from({ length: 30 }, () => scorePacket(truth({ allergens: { present: [], may_contain: [] } }), ok(perfect()))));
    expect(s.allergenRecall.rate).toBeNull();
    expect(s.gate.allergenRecall).toBe(false);
  });
  it("the report shows the gate and lists each problem packet", () => {
    const scores = [scorePacket(truth(), ok(output([field("energy", "48", "kcal")])))];
    const md = renderReport({ runId: "r1", provider: "anthropic", model: "m", promptVersion: "P2", promptHash: "abc", calls: 1 }, summarize(scores), scores);
    expect(md).toContain("## Release gate: FAIL");
    expect(md).toContain("### biscuit-1 (ok)");
    expect(md).toContain("- Wrong: energy per_100g: 480 kcal (read 48)");
  });
});

describe("truth.json schema", () => {
  it("accepts the empty starter file and a valid packet", () => {
    expect(TruthFileZ.safeParse({ version: 1, packets: [] }).success).toBe(true);
    expect(TruthFileZ.safeParse({ version: 1, packets: [truth()] }).success).toBe(true);
  });
  it("refuses unknown allergens, duplicate ids or rows, bad values and bad ids", () => {
    const bad = (p: object) => TruthFileZ.safeParse({ version: 1, packets: [p] }).success;
    expect(bad(truth({ allergens: { present: ["nuts"], may_contain: [] } }))).toBe(false);
    expect(bad(truth({ nutrients: [...truth().nutrients, truth().nutrients[0]] }))).toBe(false);
    expect(bad(truth({ nutrients: [{ nutrient_id: "sodium", basis: "per_100g", value: "about 4", unit: "mg" }] }))).toBe(false);
    expect(bad(truth({ id: "../etc" }))).toBe(false);
    expect(TruthFileZ.safeParse({ version: 1, packets: [truth(), truth()] }).success).toBe(false);
  });
});
