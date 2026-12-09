import { describe, expect, it } from "vitest";
import { basisValue, hundredUnit } from "./basisView";

const r = (o: Partial<Parameters<typeof basisValue>[0]>) => ({ declaredValue: "14.3", declaredUnit: "g" as const, basis: "per_100g" as const, servingQty: "30", servingUnit: "g" as const, ...o });

describe("basisValue", () => {
  it("returns the printed value unrounded on its own basis", () => {
    expect(basisValue(r({ declaredValue: "14.33" }), "per_100")).toBe("14.33");
    expect(basisValue(r({ basis: "per_serving", declaredValue: "4.29" }), "per_serving")).toBe("4.29");
  });
  it("converts per 100 g to a gram serving (Stitch rounding)", () => {
    expect(basisValue(r({}), "per_serving")).toBe("4.3");
    expect(basisValue(r({ declaredValue: "386", declaredUnit: "kcal" }), "per_serving")).toBe("116");
    expect(basisValue(r({ declaredValue: "210", declaredUnit: "mg" }), "per_serving")).toBe("63");
    expect(basisValue(r({ declaredValue: "40" }), "per_serving")).toBe("12");
  });
  it("converts a per-serving value back to per 100", () => {
    expect(basisValue(r({ basis: "per_serving", declaredValue: "3" }), "per_100")).toBe("10");
  });
  it("keeps a true zero as 0", () => {
    expect(basisValue(r({ declaredValue: "0" }), "per_serving")).toBe("0");
  });
  it("never turns a missing value or an impossible conversion into 0", () => {
    expect(basisValue(r({ declaredValue: null }), "per_100")).toBeNull();
    expect(basisValue(r({ servingQty: null }), "per_serving")).toBeNull();
    expect(basisValue(r({ servingQty: "0" }), "per_serving")).toBeNull();
    expect(basisValue(r({ servingUnit: "ml" }), "per_serving")).toBeNull(); // per 100 g vs a ml serving
    expect(basisValue(r({ basis: "per_100ml", servingUnit: "g" }), "per_serving")).toBeNull();
    expect(basisValue(r({ basis: "per_pack" }), "per_100")).toBeNull();
    expect(basisValue(r({ basis: "per_serving", servingUnit: "piece" as never }), "per_100")).toBeNull();
  });
  it("converts per 100 ml to a ml serving", () => {
    expect(basisValue(r({ basis: "per_100ml", servingQty: "200", servingUnit: "ml", declaredValue: "5" }), "per_serving")).toBe("10");
  });
});

describe("hundredUnit", () => {
  it("is ml only for liquid labels", () => {
    expect(hundredUnit([{ basis: "per_100g", servingUnit: "g" }])).toBe("g");
    expect(hundredUnit([{ basis: "per_100ml", servingUnit: "ml" }])).toBe("ml");
    expect(hundredUnit([{ basis: "per_serving", servingUnit: "ml" }])).toBe("ml");
  });
});
