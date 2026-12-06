import { describe, expect, it } from "vitest";
import fc from "fast-check";
import { canonicalGtin, cleanBrand, normalizeText, parsePack, samePack, sameGtin, tokens } from "./normalise";
import { ProductCandidateZ } from "@/contracts/candidate";

describe("normalizeText — multilingual, never destroys Indic text", () => {
  it("folds Latin case, punctuation and accents", () => {
    expect(normalizeText("  Nestlé  Maggi-Masala! ")).toBe("nestle maggi masala");
  });
  it("keeps Kannada letters and combining marks intact", () => {
    expect(normalizeText("ಪಾರ್ಲೆ-ಜಿ")).toBe("ಪಾರ್ಲೆ ಜಿ");
    expect(normalizeText("ಪಾರ್ಲೆ").length).toBeGreaterThan(3);
    expect(normalizeText("ಕೊ")).toBe("ಕೊ"); // vowel sign survives NFKD→NFC
  });
  it("mixed English/Kannada query", () => {
    expect(tokens("Parle ಜಿ biscuit")).toEqual(["parle", "ಜಿ", "biscuit"]);
  });
  it("Kannada digits become ASCII digits", () => expect(normalizeText("೨೦೦ g")).toBe("200 g"));
  it("is idempotent (property)", () => fc.assert(fc.property(fc.string(), (s) => normalizeText(normalizeText(s)) === normalizeText(s))));
  it("null/empty → empty", () => expect([normalizeText(null), normalizeText(""), tokens(undefined)]).toEqual(["", "", []]));
});

describe("cleanBrand", () => {
  it.each([["xx:Parle Biscuits", "Parle Biscuits"], ["Britannia, Other", "Britannia"], ["en:Lay's", "Lay's"], ["", null], [undefined, null]])("%s", (i, o) => expect(cleanBrand(i as string)).toBe(o));
});

describe("GTIN canonical form", () => {
  it("EAN-13, UPC-A and GTIN-14 with zero indicator are the same item", () => {
    expect(canonicalGtin("8901063139374")).toBe("08901063139374");
    expect(sameGtin("036000291452", "0036000291452")).toBe(true);
    expect(sameGtin("036000291452", "00036000291452")).toBe(true);
  });
  it("UPC-E expands to its UPC-A", () => expect(sameGtin("04252614", "042100005264")).toBe(true));
  it("a GTIN-14 with a non-zero indicator is a different trade item", () => expect(sameGtin("10012345678902", "0012345678905")).toBe(false));
  it("different or invalid codes never match", () => {
    expect(sameGtin("8901063139374", "8901063139375")).toBe(false);
    expect(sameGtin("12", "12")).toBe(false);
    expect(sameGtin(null, "8901063139374")).toBe(false);
  });
});

describe("parsePack — decimal-safe, pack is not a variant", () => {
  it.each([
    ["60g", "60", "g", null],
    ["60 G", "60", "g", null],
    ["1.5 kg", "1500", "g", null],
    ["0.1 l", "100", "ml", null],
    ["500 ml", "500", "ml", null],
    ["6 x 60g", "60", "g", 6],
    ["200 ಗ್ರಾಂ", "200", "g", null],
    ["೨೦೦ ಗ್ರಾಂ", "200", "g", null],
    ["500 ಮಿ.ಲೀ", "500", "ml", null],
  ])("%s", (t, q, u, c) => expect(parsePack(t)).toEqual({ qty: q, unit: u, count: c }));
  it.each(["70", "Classic", "", "abc g", "0 g", "1 unit", "99999999 g"])("not a pack size: %j", (t) => expect(parsePack(t)).toEqual({ qty: null, unit: null, count: null }));
  it("0.1 + 0.2 style values do not drift", () => expect(parsePack("0.3 kg").qty).toBe("300"));
  it("samePack: unknown is neither same nor different", () => {
    expect(samePack(parsePack("60g"), parsePack("0.06 kg"))).toBe(true);
    expect(samePack(parsePack("60g"), parsePack("70g"))).toBe(false);
    expect(samePack(parsePack("60g"), parsePack("6 x 60g"))).toBe(false);
    expect(samePack(parsePack("60g"), parsePack("70"))).toBeNull();
  });
});

const base = {
  source: "open_food_facts", sourceId: "8901063139374", sourceUrl: "https://world.openfoodfacts.org/product/8901063139374", retrievedAt: "2026-12-06T00:00:00.000Z",
  barcode: "8901063139374", brand: "Britannia", name: "BOURBON", variant: null, packQty: "60", packUnit: "g", packCount: null, packText: "60g", manufacturer: null,
  market: "INDIA", countriesTags: ["en:india"], categoryTags: [], imageUrl: null, isSample: false, evidence: "community",
};
describe("ProductCandidateZ", () => {
  it("accepts a well-formed candidate", () => expect(ProductCandidateZ.safeParse(base).success).toBe(true));
  it("rejects a non-OFF image host (no arbitrary URL ever becomes an image reference)", () => {
    expect(ProductCandidateZ.safeParse({ ...base, imageUrl: "https://evil.example/x.jpg" }).success).toBe(false);
    expect(ProductCandidateZ.safeParse({ ...base, imageUrl: "http://images.openfoodfacts.org/x.jpg" }).success).toBe(false);
    expect(ProductCandidateZ.safeParse({ ...base, imageUrl: "https://images.openfoodfacts.org/images/products/1/front.jpg" }).success).toBe(true);
  });
  it("rejects a bad barcode, a non-decimal quantity and an unknown source", () => {
    expect(ProductCandidateZ.safeParse({ ...base, barcode: "89x" }).success).toBe(false);
    expect(ProductCandidateZ.safeParse({ ...base, packQty: "1e3" }).success).toBe(false);
    expect(ProductCandidateZ.safeParse({ ...base, source: "upcitemdb" }).success).toBe(false);
  });
  it("carries no nutrient or verification field (unknown keys are stripped)", () => {
    const r = ProductCandidateZ.parse({ ...base, nutrients: [1], verified: true });
    expect(Object.keys(r)).not.toContain("nutrients");
    expect(Object.keys(r)).not.toContain("verified");
  });
});
