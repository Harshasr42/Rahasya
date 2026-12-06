import { describe, expect, it } from "vitest";
import type { ProductCandidate } from "@/contracts/candidate";
import { classifyCandidate, resolveCandidates, sourcesAgree } from "./classify";

const cand = (o: Partial<ProductCandidate> = {}): ProductCandidate => ({
  source: "open_food_facts", sourceId: "x", sourceUrl: null, retrievedAt: null, barcode: "8901063139374", brand: "Britannia", name: "Bourbon", variant: null,
  packQty: "60", packUnit: "g", packCount: null, packText: "60g", manufacturer: null, market: "INDIA", countriesTags: ["en:india"], categoryTags: [], imageUrl: null,
  isSample: false, evidence: "community", ...o,
});
const SCAN = { barcode: "8901063139374", expectedMarket: "INDIA" as const };

describe("classifyCandidate — barcode scan", () => {
  it("same GTIN + coherent record → exact, with the reasons recorded", () => {
    const v = classifyCandidate(SCAN, cand());
    expect(v.verdict).toBe("exact");
    expect(v.reasons).toContain("barcode_equal");
  });
  it("same item in another representation (UPC-A stored as EAN-13) → exact", () => {
    expect(classifyCandidate({ barcode: "036000291452" }, cand({ barcode: "0036000291452", market: "UNKNOWN", countriesTags: [] })).verdict).toBe("exact");
  });
  it("returned code differs from the scan → none (never a match)", () => {
    expect(classifyCandidate(SCAN, cand({ barcode: "8901063139375" }))).toEqual({ verdict: "none", reasons: ["returned_code_differs"] });
  });
  it("barcode-only record (no brand, no name) → insufficient, NOT exact", () => {
    expect(classifyCandidate(SCAN, cand({ brand: null, name: null })).verdict).toBe("insufficient");
  });
  it("name without brand, or brand without name → likely (user must confirm)", () => {
    expect(classifyCandidate(SCAN, cand({ brand: null })).verdict).toBe("likely");
    expect(classifyCandidate(SCAN, cand({ name: null })).verdict).toBe("likely");
  });
  it("candidate without any barcode cannot be exact for a scan", () => {
    expect(classifyCandidate(SCAN, cand({ barcode: null })).verdict).toBe("insufficient");
  });
  it("sold only in another market → different_market", () => {
    expect(classifyCandidate(SCAN, cand({ market: "OTHER", countriesTags: ["en:france"] })).verdict).toBe("different_market");
  });
  it("unknown market is not a conflict, but is recorded", () => {
    const v = classifyCandidate(SCAN, cand({ market: "UNKNOWN", countriesTags: [] }));
    expect(v.verdict).toBe("exact");
    expect(v.reasons).toContain("market_not_stated");
  });
  it("extra evidence: other variant / other pack / other brand", () => {
    expect(classifyCandidate({ ...SCAN, variant: "Cream" }, cand({ variant: "Chocolate" })).verdict).toBe("different_variant");
    expect(classifyCandidate({ ...SCAN, name: "Bourbon", brand: "Britannia", packText: "100g" }, cand()).verdict).toBe("different_pack");
    expect(classifyCandidate({ ...SCAN, name: "Bourbon", brand: "Sunfeast" }, cand()).verdict).toBe("ambiguous");
  });
  it("pack stated as a bare number is not read as a pack size (no false pack conflict)", () => {
    expect(classifyCandidate({ ...SCAN, name: "Bourbon", brand: "Britannia", packText: "70" }, cand()).verdict).toBe("exact");
  });
  it("Kannada name evidence is compared, not erased", () => {
    const c = cand({ name: "ಪಾರ್ಲೆ ಜಿ", brand: "Parle" });
    expect(classifyCandidate({ ...SCAN, name: "ಪಾರ್ಲೆ ಜಿ", brand: "Parle" }, c).verdict).toBe("exact");
    expect(classifyCandidate({ ...SCAN, name: "ಮೇರಿ", brand: "Parle" }, c).verdict).toBe("ambiguous");
  });
});

describe("classifyCandidate — text only (search): never exact", () => {
  const q = { name: "Bourbon", brand: "Britannia" };
  it("full name+brand agreement with an unknown variant → likely", () => {
    const v = classifyCandidate(q, cand({ barcode: null }));
    expect(v.verdict).toBe("likely");
    expect(v.reasons).toContain("no_barcode_evidence");
  });
  it("different name → none; different variant/pack → their own verdicts", () => {
    expect(classifyCandidate(q, cand({ name: "Good Day" })).verdict).toBe("none");
    expect(classifyCandidate({ ...q, variant: "Cream" }, cand({ variant: "Chocolate" })).verdict).toBe("different_variant");
    expect(classifyCandidate({ ...q, packText: "100g" }, cand()).verdict).toBe("different_pack");
  });
  it("no evidence at all → insufficient", () => expect(classifyCandidate({}, cand()).verdict).toBe("insufficient"));
});

describe("resolveCandidates", () => {
  const cat = cand({ source: "rahasya_catalogue", sourceId: "uuid-1", evidence: "curated", name: "Bourbon", brand: "Britannia" });
  it("no candidates → none", () => expect(resolveCandidates(SCAN, []).verdict).toBe("none"));
  it("a code-mismatched record is dropped, not offered", () => {
    expect(resolveCandidates(SCAN, [cand({ barcode: "8901063139375" })])).toMatchObject({ verdict: "none", groups: [] });
  });
  it("two sources that agree → ONE group, both kept (never merged), exact", () => {
    const r = resolveCandidates(SCAN, [cat, cand({ name: "BOURBON" })]);
    expect(r.verdict).toBe("exact");
    expect(r.groups).toHaveLength(1);
    expect(r.groups[0].members).toEqual([0, 1]);
  });
  it("two sources that disagree about the brand → ambiguous, two groups", () => {
    const r = resolveCandidates(SCAN, [cat, cand({ brand: "Sunfeast" })]);
    expect(r.verdict).toBe("ambiguous");
    expect(r.groups).toHaveLength(2);
    expect(r.reasons).toContain("sources_disagree_brand");
  });
  it("two catalogue rows for one barcode with different pack → ambiguous", () => {
    const r = resolveCandidates(SCAN, [cat, { ...cat, sourceId: "uuid-2", packQty: "120" }]);
    expect(r.verdict).toBe("ambiguous");
    expect(r.reasons).toContain("sources_disagree_pack");
  });
  it("exact in one source, barcode-only in the other → still exact via the coherent record", () => {
    const r = resolveCandidates(SCAN, [cat, cand({ brand: null, name: null })]);
    expect(r.verdict).toBe("exact");
  });
  it("only a foreign-market record → different_market", () => {
    expect(resolveCandidates(SCAN, [cand({ market: "OTHER", countriesTags: ["en:france"] })]).verdict).toBe("different_market");
  });
  it("only incomplete records → insufficient", () => expect(resolveCandidates(SCAN, [cand({ brand: null, name: null })]).verdict).toBe("insufficient"));
  it("sourcesAgree: brand words repeated in one name are compatible", () => {
    expect(sourcesAgree(cand({ name: "Britannia Bourbon" }), cand({ name: "Bourbon" })).agree).toBe(true);
  });
});
