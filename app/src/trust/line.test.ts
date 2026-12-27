import { describe, expect, it } from "vitest";
import type { CurrentProduct } from "@/components/AppState";
import type { IdentityHandoff } from "@/contracts/candidate";
import { checkSanity } from "@/nutrition/sanity";
import { rec } from "@/nutrition/testkit";
import type { NutrientRecord } from "@/types/nutrition";
import { licenceFormat, trustLine } from "./line";

const product = (over: Partial<CurrentProduct["product"]> = {}): CurrentProduct["product"] => ({
  name: "Marie", brand: "Britannia", variant: null, netQty: "100", netUnit: "g", servingQty: null, servingUnit: null, piecesPerServing: null, fssaiLicence: null, barcode: "8901063011236", ...over,
});
const offRow = (o: Partial<NutrientRecord>) => rec({ source: "open_food_facts", evidenceStatus: "external_community", extractionState: "external_record", basis: "per_100g", ...o });
const packRow = (o: Partial<NutrientRecord>) => rec({ source: "package_photo", evidenceStatus: "user_confirmed_against_package", extractionState: "user_confirmed", basis: "per_100g", ...o });
const scan = (nutrients: NutrientRecord[], p: Partial<CurrentProduct["product"]> = {}, scanId = "off:8901063011236"): CurrentProduct =>
  ({ scanId, product: product(p), nutrients, ingredients: null, allergenTags: [], tracesTags: [] }) as unknown as CurrentProduct;
const scanned = (code: string) => ({ scannedBarcode: code, confirmedBy: "auto", candidate: null }) as unknown as IdentityHandoff;

describe("licenceFormat (FSSAI 14 digits, format only)", () => {
  it.each([
    [null, "not_read"],
    ["  ", "not_read"],
    ["10012345678901", "format_ok"],
    ["Lic. No. 1001 2345 6789 01", "format_ok"],
    ["Lic. No. 10012345678901, Mfd. Lic. No. 20012345678902", "format_ok"],
    ["1001234567890", "format_wrong"],
    ["100123456789012", "format_wrong"],
    ["Lic. No. unreadable", "format_wrong"],
  ] as const)("%s → %s", (text, want) => expect(licenceFormat(text)).toBe(want));
});

describe("trustLine (T6)", () => {
  const good = [offRow({ nutrientId: "energy", declaredValue: "450", declaredUnit: "kcal" }), offRow({ nutrientId: "carbohydrate", declaredValue: "70" }), offRow({ nutrientId: "total_sugars", declaredValue: "20" })];

  it("exact barcode only when the user's own scanned barcode opened this database record", () => {
    expect(trustLine(scan(good, { dataSource: "open_food_facts" }), scanned("8901063011236"), null).identity).toBe("exact_barcode");
    expect(trustLine(scan(good, { dataSource: "open_food_facts" }), scanned("8901063099999"), null).identity).not.toBe("exact_barcode");
    // Opened from search with no scan: the user's pick, never a barcode match.
    expect(trustLine(scan(good, { dataSource: "open_food_facts" }), null, null).identity).toBe("user_confirmed");
  });

  it("a packet photo is user_confirmed only once every value is confirmed, else unconfirmed", () => {
    const confirmed = [packRow({ nutrientId: "total_sugars", declaredValue: "20" })];
    expect(trustLine(scan(confirmed, { dataSource: "package_photo" }, "s1"), null, null)).toMatchObject({ identity: "user_confirmed", basis: "your_packet" });
    const waiting = [packRow({ nutrientId: "total_sugars", declaredValue: "20", extractionState: "awaiting_confirmation" })];
    expect(trustLine(scan(waiting, { dataSource: "package_photo" }, "s1"), null, null).identity).toBe("unconfirmed");
  });

  it("basis: OFF, community-agreed, community, none", () => {
    expect(trustLine(scan(good), null, null).basis).toBe("off");
    const agreed = [rec({ source: "community", evidenceStatus: "community_agreed", nutrientId: "sodium", declaredValue: "400", declaredUnit: "mg" })];
    expect(trustLine(scan(agreed), null, null).basis).toBe("community_agreed");
    const single = [rec({ source: "community", evidenceStatus: "community_single", nutrientId: "sodium", declaredValue: "400", declaredUnit: "mg" })];
    expect(trustLine(scan(single), null, null).basis).toBe("community");
    expect(trustLine(scan([offRow({ nutrientId: "sodium", declaredValue: null, unavailableReason: "not_declared" })]), null, null).basis).toBe("none");
  });

  it("a web listing, another pack or an estimate is named as such, never as a database record", () => {
    for (const [source, evidenceStatus] of [["web", "web_listing"], ["other_pack", "other_pack"], ["estimate", "estimated"]] as const)
      expect(trustLine(scan([offRow({ source, evidenceStatus })]), null, null).basis).toBe(source);
  });

  it("counts one check per declared field; a contradiction or a row under review goes to 'to check'", () => {
    expect(trustLine(scan(good), null, null)).toMatchObject({ passed: 3, toCheck: [] });
    const bad = [offRow({ nutrientId: "carbohydrate", declaredValue: "10" }), offRow({ nutrientId: "total_sugars", declaredValue: "30" }), offRow({ nutrientId: "sodium", declaredValue: "400", declaredUnit: "mg", extractionState: "needs_review" })];
    const l = trustLine(scan(bad), null, checkSanity(bad));
    expect(l.passed).toBe(0);
    expect(l.toCheck).toEqual([{ kind: "field", nutrientId: "carbohydrate" }, { kind: "field", nutrientId: "total_sugars" }, { kind: "field", nutrientId: "sodium" }]);
  });

  it("label-text findings (allergen statement, veg mark) are their own checks; table findings are not counted twice", () => {
    const l = trustLine(scan(good), null, { findings: [{ code: "veg_mark_conflict", nutrients: [], detail: {} }, { code: "sugars_exceed_carbohydrate", nutrients: ["total_sugars"], detail: {} }] });
    expect(l.toCheck).toEqual([{ kind: "label", code: "veg_mark_conflict" }]);
  });

  it("FSSAI licence: a 14-digit number passes, a wrong format is to check, none read is not counted", () => {
    expect(trustLine(scan(good, { fssaiLicence: "10012345678901" }), null, null)).toMatchObject({ passed: 4, licence: "format_ok" });
    expect(trustLine(scan(good, { fssaiLicence: "1001234" }), null, null).toCheck).toContainEqual({ kind: "licence" });
    expect(trustLine(scan(good), null, null)).toMatchObject({ passed: 3, licence: "not_read" });
  });
});
