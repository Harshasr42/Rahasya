import { describe, expect, it } from "vitest";
import type { CatalogueProduct } from "@/types/catalogue";
import { dbTerms, parseQuery, rankProducts, withinOneEdit } from "./search";

const P = (id: string, brand: string, name: string, variant: string, netQty: string, netUnit: "g" | "ml" = "g"): CatalogueProduct => ({ id, brand, name, variant, netQty, netUnit } as CatalogueProduct);
const CAT = [
  P("1", "Parle", "Parle-G", "Original", "200"),
  P("2", "Parle", "Parle-G", "Original", "100"),
  P("3", "Parle", "Monaco", "Salted", "200"),
  P("4", "Britannia", "Good Day", "Cashew", "100"),
  P("5", "Britannia", "Good Day", "Butter", "100"),
  P("6", "Lay's", "Classic", "Salted", "50"),
  P("7", "ಪಾರ್ಲೆ", "ಪಾರ್ಲೆ ಜಿ", "ಮೂಲ", "200"),
  P("8", "Nestlé", "Maggi", "Masala", "70"),
  P("9", "Sunfeast", "Dark Fantasy", "Choco Fills", "75"),
];
const text = (s: string) => {
  const q = parseQuery(s);
  if (q.kind !== "text") throw new Error(q.kind);
  return q;
};
const ids = (s: string) => rankProducts(CAT, text(s)).map((r) => r.product.id);

describe("parseQuery", () => {
  it("valid barcode → barcode (spaces and hyphens allowed), routed to discovery not name search", () => {
    expect(parseQuery("8901 0631-39374")).toEqual({ kind: "barcode", code: "8901063139374" });
  });
  it("digits with a wrong check digit / odd length → bad_barcode, not a name search", () => {
    expect(parseQuery("8901063139375")).toMatchObject({ kind: "bad_barcode", reason: "bad_check_digit" });
    expect(parseQuery("890106313")).toMatchObject({ kind: "bad_barcode", reason: "invalid" });
  });
  it("short numbers stay text (a pack count is not a barcode)", () => {
    expect(parseQuery("100")).toMatchObject({ kind: "text" });
  });
  it("too short → empty", () => expect(parseQuery(" a ").kind).toBe("empty"));
  it("pack size is parsed out and kept apart from the name words", () => {
    expect(parseQuery("parle g 200g")).toMatchObject({ kind: "text", tokens: ["parle", "g"], pack: { qty: "200", unit: "g", count: null }, packText: "200g" });
    expect(parseQuery("maggi 1.5 kg")).toMatchObject({ tokens: ["maggi"], pack: { qty: "1500", unit: "g" } });
    expect(parseQuery("pepsi 2 l")).toMatchObject({ tokens: ["pepsi"], pack: { qty: "2000", unit: "ml" } });
  });
  it("a number that is not a pack stays a word: '5 star' has no pack", () => {
    expect(parseQuery("5 star")).toMatchObject({ tokens: ["5", "star"], pack: null });
  });
  it("Kannada query and Kannada pack unit", () => {
    expect(parseQuery("ಪಾರ್ಲೆ ೨೦೦ ಗ್ರಾಂ")).toMatchObject({ tokens: ["ಪಾರ್ಲೆ"], pack: { qty: "200", unit: "g" } });
  });
  it("only a pack typed → text with no tokens (a name is still needed)", () => {
    expect(parseQuery("200g")).toMatchObject({ kind: "text", tokens: [], pack: { qty: "200" } });
  });
});

describe("rankProducts — deterministic, multilingual, no false matches", () => {
  it("all tokens must match: 'parle monaco' finds Monaco only", () => expect(ids("parle monaco")).toEqual(["3"]));
  it("variant words narrow: 'good day cashew' → the Cashew variant", () => expect(ids("good day cashew")).toEqual(["4"]));
  it("spacing and hyphen variants: 'parle g' = 'Parle-G' = 'parleg'", () => {
    expect(ids("parle g")).toEqual(expect.arrayContaining(["1", "2"]));
    expect(ids("parleg")).toEqual(expect.arrayContaining(["1", "2"]));
    expect(ids("parle-g")).toEqual(expect.arrayContaining(["1", "2"]));
  });
  it("apostrophes and accents: 'lays' → Lay's, 'nestle' → Nestlé", () => {
    expect(ids("lays")).toEqual(["6"]);
    expect(ids("nestle maggi")).toEqual(["8"]);
  });
  it("half-typed last word is a prefix ('good d' → Good Day); a half-typed EARLIER word is not", () => {
    expect(ids("good d")).toEqual(["5", "4"]); // same quality: alphabetical (Butter before Cashew)
    expect(ids("g day")).toEqual([]);
  });
  it("Kannada query finds the Kannada record, and only it", () => expect(ids("ಪಾರ್ಲೆ")).toEqual(["7"]));
  it("mixed English/Kannada: 'parle ಜಿ' needs both words → only the Kannada-named row has ಜಿ", () => expect(ids("ಜಿ ಪಾರ್ಲೆ")).toEqual(["7"]));
  it("a Kannada word that is nowhere in the catalogue matches nothing (no empty-string match-all)", () => {
    expect(ids("ಕಾಫಿ")).toEqual([]);
    expect(parseQuery("ಕ").kind).toBe("empty");
  });
  it("pack in query orders same-pack first, then unknown, then different — others are kept, not hidden", () => {
    const r = rankProducts(CAT, text("parle g 200g"));
    expect(r.map((x) => [x.product.id, x.pack])).toEqual([["1", "same"], ["2", "different"]]);
  });
  it("a typo on a long word is found but flagged fuzzy and ranked after real matches", () => {
    const r = rankProducts(CAT, text("sunfest"));
    expect(r).toHaveLength(1);
    expect(r[0].quality).toBe("fuzzy");
    const mix = rankProducts([...CAT, P("10", "Sunfeast", "Sunfest Cream", "x", "50")], text("sunfest"));
    expect(mix[0].product.id).toBe("10");
    expect(mix[0].quality).toBe("exact");
  });
  it("short words never match by typo (no false matches): 'goof' ≠ Good", () => expect(ids("goof day")).toEqual([]));
  it("different brand with the same product name is not merged or hidden", () => {
    const two = [P("a", "Parle", "Hide & Seek", "Choco", "100"), P("b", "Sunfeast", "Hide & Seek", "Choco", "100")];
    expect(rankProducts(two, text("hide seek")).map((r) => r.product.id)).toEqual(["a", "b"]);
    expect(rankProducts(two, text("sunfeast hide")).map((r) => r.product.id)).toEqual(["b"]);
  });
  it("same input → same order (deterministic)", () => expect(ids("good day")).toEqual(ids("good day")));
  it("empty tokens → no results", () => expect(rankProducts(CAT, { kind: "text", tokens: [], pack: null, packText: null })).toEqual([]));
});

describe("helpers", () => {
  it("withinOneEdit", () => {
    expect(withinOneEdit("sunfest", "sunfeast")).toBe(true);
    expect(withinOneEdit("sunfeats", "sunfeast")).toBe(true);
    expect(withinOneEdit("sunfxxt", "sunfeast")).toBe(false);
    expect(withinOneEdit("a", "a")).toBe(true);
  });
  it("dbTerms: ≤3 terms, 3-character prefixes of the longest tokens, Kannada kept", () => {
    expect(dbTerms(text("parle monaco salted extra"))).toEqual(["mon", "sal", "par"]);
    expect(dbTerms(text("ಪಾರ್ಲೆ"))).toEqual(["ಪಾರ"]);
  });
});
