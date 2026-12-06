import { describe, expect, it } from "vitest";
import { gtinValid, identityGaps, marketOf, resolveIdentity } from "./identity";
import { validateProduct, validateFields, meetsLevel } from "./fieldValidation";
import { mk } from "./testRecords";
import type { EvidenceStatus } from "@/types/nutrition";

const IN = ["en:india"];
const base = { barcode: "4006381333931", name: "Boost", brand: "Horlicks", variant: "Chocolate", packQty: "500", packUnit: "g", countriesTags: IN };
const core = (ev: EvidenceStatus = "external_community") => [mk("energy", "380", "kcal"), mk("total_sugars", "35"), mk("sodium", "0.5"), mk("saturated_fat", "1")].map((r) => ({ ...r, evidenceStatus: ev }));

describe("identity", () => {
  it("checks the GS1 check digit", () => {
    expect(gtinValid("4006381333931")).toBe(true);
    expect(gtinValid("96385074")).toBe(true);
    expect(gtinValid("4006381333932")).toBe(false);
    expect(gtinValid("abc")).toBe(false);
  });
  it("exact barcode + variant + pack = EXACT_MATCH", () => expect(resolveIdentity(base, { ...base }).status).toBe("EXACT_MATCH"));
  it("same barcode but a different variant is ambiguous, not exact", () => {
    const r = resolveIdentity(base, { ...base, variant: "Vanilla" });
    expect(r.status).toBe("AMBIGUOUS_MATCH");
    expect(r.reasons).toContain("variant_differs");
  });
  it("wrong barcode with the same name is NO_MATCH", () => {
    const r = resolveIdentity(base, { ...base, barcode: "96385074" });
    expect(r.status).toBe("NO_MATCH");
    expect(r.reasons).toContain("same_name_different_barcode");
  });
  it("same brand, different flavour (no barcodes) is a different product", () => {
    const a = { ...base, barcode: null };
    expect(resolveIdentity(a, { ...a, variant: "Vanilla" }).status).toBe("NO_MATCH");
    expect(resolveIdentity(a, { ...a }).status).toBe("LIKELY_MATCH");
  });
  it("different market formulation is not mixed; unknown market stays UNKNOWN", () => {
    expect(resolveIdentity(base, { ...base, countriesTags: ["en:united-kingdom"] }).status).toBe("AMBIGUOUS_MATCH");
    expect(marketOf([])).toBe("UNKNOWN");
    expect(resolveIdentity(base, { ...base, countriesTags: [] }).market).toBe("UNKNOWN");
  });
  it("cannot identify without a barcode or name+brand", () => expect(resolveIdentity({ name: "Boost" }, base).status).toBe("INSUFFICIENT_IDENTITY_DATA"));
  it("lists identity gaps", () => expect(identityGaps({ name: "x", brand: "y" })).toEqual(["variant", "pack_size"]));
});

describe("field validation", () => {
  it("keeps missing, not declared and real zero apart", () => {
    const f = validateFields([mk("total_sugars", null), mk("sodium", "0"), mk("fibre", null, null, { unavailableReason: "not_declared" })]);
    expect(f.find((x) => x.nutrientId === "total_sugars")?.status).toBe("MISSING");
    expect(f.find((x) => x.nutrientId === "sodium")?.status).toBe("ZERO_DECLARED");
    expect(f.find((x) => x.nutrientId === "fibre")?.status).toBe("NOT_DECLARED");
  });
  it("flags negative values and bad units without changing them", () => {
    const f = validateFields([mk("protein", "-1"), mk("sodium", "5", "kcal")]);
    expect(f.map((x) => x.status)).toEqual(["INVALID", "INVALID"]);
    expect(f[0].value).toBe("-1");
  });
  it("community data with all core fields is PARTIALLY_VERIFIED; curated double-transcribed is VERIFIED", () => {
    expect(validateProduct({ nutrients: core(), evidence: "external_community" }).status).toBe("PARTIALLY_VERIFIED");
    expect(validateProduct({ nutrients: core("double_transcribed"), evidence: "double_transcribed" }).status).toBe("VERIFIED");
  });
  it("identity verified but nutrition missing is INSUFFICIENT_DATA, not VERIFIED", () => {
    expect(validateProduct({ nutrients: [mk("protein", "3")], identity: "EXACT_MATCH" }).status).toBe("INSUFFICIENT_DATA");
  });
  it("conflicts, identity mismatch and flagged core fields block verification", () => {
    expect(validateProduct({ nutrients: core(), conflicts: ["sodium differs"] }).status).toBe("CONFLICTING_DATA");
    expect(validateProduct({ nutrients: core(), identity: "NO_MATCH" }).status).toBe("IDENTITY_MISMATCH");
    const bad = [mk("energy", "380", "kcal"), mk("carbohydrate", "80"), mk("total_sugars", "0"), mk("sodium", "0.5"), mk("saturated_fat", "1")];
    expect(validateProduct({ nutrients: bad, ingredients: "Sugar, malt extract" }).status).toBe("UNVERIFIED");
  });
  it("operation levels", () => {
    expect(meetsLevel("UNVERIFIED", "display")).toBe(true);
    expect(meetsLevel("UNVERIFIED", "recommend")).toBe(false);
    expect(meetsLevel("PARTIALLY_VERIFIED", "recommend")).toBe(true);
  });
});
