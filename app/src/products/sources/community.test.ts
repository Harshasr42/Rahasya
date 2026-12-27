// Community records → candidates and Quick View records: agreed version first, conflicts show no values, a single entry
// is labelled as one user's, and nothing ever carries a contributor id.
import { describe, expect, it } from "vitest";
import { communityCandidate, communityProducts, createCommunityAdapter, isAgreedCommunity, type ContributionRow, type VersionRow } from "./community";
import { catalogueToCurrent } from "@/lib/productView";
import { allergenAlerts } from "@/nutrition/labelIntel";
import { calculate } from "@/nutrition/engine";

const key = { barcode: "08901063011236", pack_qty: "100", pack_unit: "g" as const, variant_key: "", market: "INDIA" as const, preparation: "as_sold" as const };
const N = [{ nutrientId: "total_sugars" as const, value: "25", unit: "g" as const, basis: "per_100g" as const }];
const contrib = (id: string, o: Partial<ContributionRow> = {}): ContributionRow => ({ ...key, id, name: "Marie Gold", brand: "Britannia", variant: null, category_tags: [], nutrients: N, status: "unconfirmed", created_at: `2026-12-0${id.length}T00:00:00Z`, ...o });
const version = (v: number, o: Partial<VersionRow> = {}): VersionRow => ({ ...key, id: `v${v}`, version: v, name: "Marie Gold", brand: "Britannia", variant: null, category_tags: ["en:biscuits"], basis: "community_agreement", nutrients: N, value_sources: { total_sugars: { basis: "community_agreement", agreeing: 3 } }, created_at: "2026-12-05T00:00:00Z", ...o });

describe("communityProducts", () => {
  it("one single entry → 'community_single' with labelled, calculable external values", () => {
    const [p] = communityProducts([], [contrib("a")]);
    expect(p.evidenceStatus).toBe("community_single");
    expect(p.nutrients[0]).toMatchObject({ source: "community", extractionState: "external_record", evidenceStatus: "community_single" });
    expect(calculate(p.nutrients[0], { kind: "quantity", value: "50", unit: "g" }).blocked).toBe(false);
    expect(isAgreedCommunity(p)).toBe(false);
  });
  it("the newest version wins over entries; admin-chosen fields are labelled as such", () => {
    const [p] = communityProducts([version(1), version(2, { nutrients: [{ ...N[0], value: "26" }] })], [contrib("a")]);
    expect(p.evidenceStatus).toBe("community_agreed");
    expect(p.nutrients[0].declaredValue).toBe("26");
    expect(isAgreedCommunity(p)).toBe(true);
    expect(communityProducts([version(1, { value_sources: { total_sugars: { basis: "admin", agreeing: 1 } } })], [])[0].evidenceStatus).toBe("community_admin");
  });
  it("label text agreed by two people reaches the allergy check; one person's text never does", () => {
    const [p] = communityProducts([version(1, { ingredients_text: "Wheat flour, sugar", allergen_statement: "Contains wheat", may_contain_statement: "May contain milk" })], []);
    const state = (id: string) => allergenAlerts(catalogueToCurrent(p)).find((a) => a.id === id)?.state;
    expect([state("wheat_gluten"), state("milk"), state("peanut")]).toEqual(["present", "may_contain", "not_found"]);
    const single = communityProducts([], [{ ...contrib("a"), ingredients_text: "Wheat flour, sugar" } as ContributionRow])[0];
    expect(allergenAlerts(catalogueToCurrent(single)).every((a) => a.state === "insufficient")).toBe(true);
  });
  it("still reads versions while the 0009 text columns do not exist", async () => {
    const asked: string[] = [];
    const db = { from: (table: string) => ({ select: (cols: string) => ({ eq: async () => (asked.push(cols), table === "contributions" ? { data: [], error: null } : cols.includes("ingredients_text") ? { data: null, error: { code: "42703" } } : { data: [version(1)], error: null }) }) }) };
    const r = await createCommunityAdapter(() => db as never).lookup("8901063011236", new AbortController().signal);
    expect(r.kind).toBe("found");
    expect(asked).toHaveLength(3);
  });
  it("entries that conflict show NO values", () => {
    const [p] = communityProducts([], [contrib("a", { status: "conflict" }), contrib("bb")]);
    expect(p.evidenceStatus).toBe("community_conflict");
    expect(p.nutrients).toEqual([]);
  });
  it("different identity keys stay different products", () => {
    expect(communityProducts([], [contrib("a"), contrib("bb", { pack_qty: "120" }), contrib("ccc", { market: "OTHER" })])).toHaveLength(3);
  });
  it("candidates carry source rahasya_community, community evidence and the market", () => {
    const c = communityCandidate(communityProducts([], [contrib("a")])[0])!;
    expect(c).toMatchObject({ source: "rahasya_community", evidence: "community", market: "INDIA", packQty: "100", packUnit: "g" });
    expect(JSON.stringify(c)).not.toMatch(/contributor/);
  });
});
