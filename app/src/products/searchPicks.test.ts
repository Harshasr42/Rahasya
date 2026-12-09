// A4: only words shared by the query and the picked product are kept; picks only break ties within a quality tier.
import { describe, expect, it } from "vitest";
import { pickKey, pickTerms, tieBreak } from "./searchPicks";
import type { Ranked } from "./search";
import type { CatalogueProduct } from "@/types/catalogue";

const p = (id: string, name: string) => ({ id, brand: "Britannia", name, variant: "" }) as CatalogueProduct;
describe("search picks", () => {
  it("stores only words that occur in both, sorted, at most 5; everything else typed is dropped", () => {
    expect(pickTerms("my diabetic mother BRITANNIA marie gold 9876543210", { brand: "Britannia", name: "Marie Gold", variant: null })).toEqual(["britannia", "gold", "marie"]);
    expect(pickTerms("a b c d e f g", { brand: "a b c d e f g", name: null, variant: null })).toHaveLength(5);
    expect(pickTerms("anything", { brand: "Other", name: "Thing", variant: null })).toEqual([]);
  });
  it("reorders only inside a run of equal pack and quality", () => {
    const r: Ranked[] = [
      { product: p("1", "Marie Gold"), quality: "exact", pack: null },
      { product: p("2", "Marie Gold Lite"), quality: "exact", pack: null },
      { product: p("3", "Marie Classic"), quality: "prefix", pack: null },
    ];
    const counts = new Map([[`britannia marie|${pickKey("2")}`, 5], [`britannia marie|${pickKey("3")}`, 99]]);
    expect(tieBreak(r, "britannia marie", counts).map((x) => x.product.id)).toEqual(["2", "1", "3"]); // 3 never jumps a better tier
    expect(tieBreak(r, "britannia marie", new Map()).map((x) => x.product.id)).toEqual(["1", "2", "3"]);
  });
});
