import { describe, expect, it } from "vitest";
import { alternateCodes, checkBarcode, gs1CheckDigit, upcEToUpcA } from "./barcode";

describe("S3 — check digits by symbology (table-driven)", () => {
  it.each([
    ["8909106018327", "gtin", "ean13"], // Boost (real demo pack)
    ["7622202818332", "gtin", "ean13"], // Dairy Milk (real demo pack)
    ["8909106018328", "bad_check_digit", "ean13"],
    ["96385074", "gtin", "ean8"],
    ["96385075", "bad_check_digit", "ean8"],
    ["036000291452", "gtin", "upca"],
    ["036000291453", "bad_check_digit", "upca"],
    ["04252614", "gtin", "upce"],
    ["10012345678902", "gtin", "gtin14"],
    ["10012345678903", "bad_check_digit", "gtin14"],
    ["8909 1060-18327", "gtin", "ean13"], // spaces and dashes are cleaned
  ])("%s → %s (%s)", (code, kind, sym) => {
    const r = checkBarcode(code);
    expect(r.kind).toBe(kind);
    if ("symbology" in r) expect(r.symbology).toBe(sym);
  });

  it.each([
    ["2012345000009", "restricted_prefix"], // EAN-13 prefix 20 (store variable-measure)
    ["2912345678901", "restricted_prefix"], // prefix 29, any check digit: never rejected as a typo
    ["4011", "store_item_code"], // a store PLU
    ["1234567", "store_item_code"],
  ])("store-internal %s is ACCEPTED (%s)", (code, reason) => {
    expect(checkBarcode(code)).toEqual({ kind: "store_internal", code, reason });
  });

  it.each([
    ["", "empty"],
    ["abc123", "not_digits"],
    ["123", "length"],
    ["123456789", "length"],
    ["123456789012345", "length"],
  ])("invalid %j → %s", (code, reason) => {
    const r = checkBarcode(code);
    expect(r.kind).toBe("invalid");
    if (r.kind === "invalid") expect(r.reason).toBe(reason);
  });

  it("gs1CheckDigit matches the known example", () => expect(gs1CheckDigit("890910601832")).toBe(7));
});

describe("UPC-E expansion", () => {
  it.each([
    ["04252614", "042100005264"],
    ["01234505", "012000003455"], ["01234565", "012345000065"],
  ])("%s → %s", (e, a) => expect(upcEToUpcA(e)).toBe(a));
  it("rejects a non-UPC-E shape", () => expect(upcEToUpcA("92345678")).toBeNull());
});

describe("alternate representations (never a different product)", () => {
  it("UPC-A also tried as EAN-13 and GTIN-14", () => {
    expect(alternateCodes("036000291452")).toEqual(expect.arrayContaining(["036000291452", "0036000291452", "00036000291452"]));
  });
  it("EAN-13 with a leading 0 is also tried as UPC-A", () => {
    expect(alternateCodes("0036000291452")).toContain("036000291452");
  });
  it("the scanned code is always first", () => expect(alternateCodes("8909106018327")[0]).toBe("8909106018327"));
  it("UPC-E includes its UPC-A expansion", () => expect(alternateCodes("04252614")).toContain("042100005264"));
  it("bad check digit → no lookups", () => expect(alternateCodes("8909106018328")).toEqual([]));
  it("store code → looked up as is", () => expect(alternateCodes("2012345000009")).toEqual(["2012345000009"]));
});
