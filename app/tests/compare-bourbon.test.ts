// Regression on REAL Open Food Facts staging data (captured 2026-12-05 by scripts/off-capture-compare.mjs):
// Britannia Bourbon 60 g (8901063139374) vs India-tagged chocolate-biscuit community records.
// Values are community data — the demo pair must still be hand-checked against the physical packets.
import { describe, expect, it } from "vitest";
import found from "../src/lib/__fixtures__/off-v3.6-product-found.json";
import choc from "../src/lib/__fixtures__/off-v2-compare-chocolate-biscuits-india.json";
import bisc from "../src/lib/__fixtures__/off-v2-compare-biscuits-india.json";
import { mapProductV36 } from "../src/lib/off/mapper";
import { compareWithCommunity, type SearchPage } from "../src/lib/off/candidates";
import type { Goal } from "../src/nutrition/alternatives";

const m = mapProductV36(found.body, "2026-12-05T13:16:42.898Z");
if (m.kind === "unrecognised_schema" || !m.data) throw new Error("fixture must map");
const d = m.data;
const pg = (f: typeof choc): SearchPage => ({ kind: "ok", count: f.body.count, products: f.body.products, retrievedAt: f.capturedAt, url: "x" });
const searched: string[] = [];
const run = (goal: Goal) => {
  searched.length = 0;
  return compareWithCommunity(
    { id: "off:8901063139374", name: d.product.name, brand: d.product.brand, variant: d.product.variant, categoryTags: d.product.categoryTags ?? [], nutrients: d.nutrients },
    goal,
    [],
    async (tag) => (searched.push(tag), tag === "en:chocolate-biscuits" ? pg(choc) : pg(bisc as typeof choc)),
  );
};

describe("Bourbon vs India chocolate biscuits (real community records)", () => {
  it("lower sugar: exact category, coverage reported, ranked locally, community group only", async () => {
    const out = await run("total_sugars");
    if (out.kind !== "ok" || out.result.status !== "ok") throw new Error("expected candidates");
    expect(out.categoryTag).toBe("en:chocolate-biscuits");
    expect(searched).toEqual(["en:chocolate-biscuits"]); // enough eligible → no second request
    expect(out.coverage[0]).toMatchObject({ countryTag: "en:india", totalMatchingRecords: 35, fetched: 34, evaluated: 20, eligible: 11 });
    // The biggest sugar cut (7 Grain Cookie) has sodium / fat trade-offs: it is classed as a trade-off, never the winner.
    const cookie = out.result.candidates.find((c) => c.product.name === "7 Grain Breakfast Cookie Choco Almond");
    expect(cookie && [cookie.goal.original.display, cookie.goal.alternative.display]).toEqual(["37.0 g", "5.8 g"]);
    expect(cookie?.tradeOffs.map((t) => t.nutrientId)).toEqual(expect.arrayContaining(["sodium", "total_fat"]));
    expect(cookie?.assessment.class).toBe("MIXED_NUTRITIONAL_TRADE_OFF");
    // Ranking: every verified-better option comes before any trade-off option; the top one is eligible, with no limit nutrient worse.
    const classes = out.result.candidates.map((c) => c.assessment.class);
    const firstOther = classes.findIndex((c) => c !== "VERIFIED_BETTER_NUTRITIONAL_OPTION");
    if (firstOther >= 0) expect(classes.slice(firstOther)).not.toContain("VERIFIED_BETTER_NUTRITIONAL_OPTION");
    const top = out.result.candidates[0];
    if (top.assessment.eligible) expect(top.assessment.evaluation.worsened.filter((r) => r.limit)).toEqual([]);
    for (const c of out.result.candidates) {
      expect(c.group).toBe("community");
      expect(c.product.evidenceStatus).toBe("external_community");
      expect(Number(c.goal.alternative.value)).toBeLessThan(Number(c.goal.original.value));
    }
    expect(out.basis).toBe("g");
  });
  it("the same product in another pack (Britannia Bourbon 120 g) is never an alternative", async () => {
    for (const goal of ["total_sugars", "sodium", "saturated_fat", "protein"] as Goal[]) {
      const out = await run(goal);
      if (out.kind !== "ok" || out.result.status !== "ok") continue;
      expect(out.result.candidates.some((c) => c.product.barcode === "8901063139206")).toBe(false);
    }
  });
  it("higher protein uses the greater-than direction", async () => {
    const out = await run("protein");
    if (out.kind !== "ok" || out.result.status !== "ok") throw new Error("expected candidates");
    // The highest-protein record may carry big sodium / saturated-fat trade-offs; eligible (clean) options rank first.
    expect(out.result.candidates.some((c) => c.goal.alternative.display === "20.0 g")).toBe(true);
    const cls = out.result.candidates.map((c) => c.assessment.eligible);
    expect(cls).toEqual([...cls].sort((x, y) => Number(y) - Number(x)));
    for (const c of out.result.candidates) expect(Number(c.goal.alternative.value)).toBeGreaterThan(Number(c.goal.original.value));
  });
  it("records without ingredients, pack size or per-100 g data are not ranked (evaluated < fetched)", async () => {
    const out = await run("saturated_fat");
    if (out.kind !== "ok") throw new Error();
    expect(out.coverage[0].evaluated).toBeLessThan(out.coverage[0].fetched);
  });
});

describe("category tag hygiene", () => {
  it("skips malformed tags (e.g. 'en:Cadbury') and searches the last well-formed one", async () => {
    const tried: string[] = [];
    await compareWithCommunity(
      { id: "off:7622202818332", name: null, brand: null, variant: null, categoryTags: ["en:snacks", "en:chocolates", "en:Cadbury"], nutrients: d.nutrients },
      "total_sugars",
      [],
      async (tag) => (tried.push(tag), { kind: "not_found" }),
    );
    expect(tried[0]).toBe("en:chocolates");
  });
});
