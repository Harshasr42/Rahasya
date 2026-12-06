import { describe, expect, it } from "vitest";
import { matchProduct } from "./match";

const ocr = { barcode: "4006381333931", name: "Boost", brand: "Horlicks", variant: "Chocolate", countriesTags: ["en:india"] };
const db = { ...ocr, id: "off:4006381333931" };

describe("matchProduct", () => {
  it("exact barcode + fields = EXACT_MATCH with score 1", () => {
    const m = matchProduct(ocr, db, true);
    expect([m.status, m.score]).toEqual(["EXACT_MATCH", 1]);
  });
  it("variant differs is not exact", () => expect(matchProduct(ocr, { ...db, variant: "Vanilla" }, true).status).toBe("AMBIGUOUS_MATCH"));
  it("wrong barcode is NO_MATCH", () => expect(matchProduct(ocr, { ...db, barcode: "96385074" }, true).status).toBe("NO_MATCH"));
  it("nothing found / not looked up", () => {
    expect(matchProduct(ocr, null, true).status).toBe("NOT_FOUND");
    expect(matchProduct(ocr, null, false).status).toBe("NOT_CHECKED");
  });
  it("record with only a barcode scores on the stated fields", () => expect(matchProduct(ocr, { id: "x", barcode: ocr.barcode }, true).score).toBe(1));
});
