// A2 validators: the shared identity is built on the server; any missing part refuses the whole request.
import { describe, expect, it } from "vitest";
import { shareableText, validateContribution } from "./contribution";
import { contributionFromScan } from "./fromScan";
import { rec } from "@/nutrition/testkit";

const good = { barcode: "8901063011236", pack: "100 g", name: "Marie Gold", brand: "Britannia", variant: "Classic", market: "INDIA", preparation: "as_sold", categoryTags: ["en:biscuits"], method: "label_photo", nutrients: [{ nutrientId: "total_sugars", value: "25", unit: "g", basis: "per_100g" }] };

describe("validateContribution", () => {
  it("builds the identity: 14-digit GTIN, pack from parsePack, normalised variant key", () => {
    const r = validateContribution(good);
    expect(r.ok && r.row.key).toEqual({ barcode: "08901063011236", packQty: "100", packUnit: "g", variantKey: "classic", market: "INDIA", preparation: "as_sold" });
    expect(validateContribution({ ...good, pack: "1 kg" }).ok && (validateContribution({ ...good, pack: "1 kg" }) as { row: { key: { packQty: string } } }).row.key.packQty).toBe("1000");
    expect(validateContribution({ ...good, variant: null }).ok && (validateContribution({ ...good, variant: null }) as { row: { key: { variantKey: string } } }).row.key.variantKey).toBe("");
  });
  it("refuses store-internal codes, bad check digits, and a missing or multi-pack size", () => {
    expect(validateContribution({ ...good, barcode: "2000000000015" })).toEqual({ ok: false, reason: "barcode" });
    expect(validateContribution({ ...good, barcode: "8901063011237" })).toEqual({ ok: false, reason: "barcode" });
    expect(validateContribution({ ...good, pack: "" })).toEqual({ ok: false, reason: "pack" });
    expect(validateContribution({ ...good, pack: "big" })).toEqual({ ok: false, reason: "pack" });
    expect(validateContribution({ ...good, pack: "6 x 60 g" })).toEqual({ ok: false, reason: "pack" });
  });
  it("refuses implausible values, wrong units, duplicates, unknown keys and an empty name", () => {
    const n = (o: object) => ({ ...good, nutrients: [{ ...good.nutrients[0], ...o }] });
    expect(validateContribution(n({ value: "450" })).ok).toBe(false); // 450 g sugar per 100 g
    expect(validateContribution(n({ unit: "kcal" })).ok).toBe(false);
    expect(validateContribution(n({ basis: "per_serving" })).ok).toBe(false);
    expect(validateContribution({ ...good, nutrients: [good.nutrients[0], good.nutrients[0]] }).ok).toBe(false);
    expect(validateContribution({ ...good, memberId: "m1" }).ok).toBe(false);
    expect(validateContribution({ ...good, name: "<<>>" }).ok).toBe(false);
  });
});

describe("only product facts are shared", () => {
  it("ingredients and allergen statements are accepted, tidied", () => {
    const r = validateContribution({ ...good, ingredientsText: "Wheat flour (62%),\n sugar", allergenStatement: "Contains wheat", mayContainStatement: null });
    expect(r.ok && r.row).toMatchObject({ ingredientsText: "Wheat flour (62%), sugar", allergenStatement: "Contains wheat", mayContainStatement: null });
    expect(validateContribution(good).ok && (validateContribution(good) as { row: { ingredientsText: unknown } }).row.ingredientsText).toBeNull(); // older senders
  });
  it("a photo, a user, household or member id, or any other field refuses the whole request", () => {
    for (const extra of ["photo", "image", "imageUrl", "userId", "householdId", "profileId", "deviceId", "contributor_id", "capturedAt"]) expect(validateContribution({ ...good, [extra]: "x" }), extra).toEqual({ ok: false, reason: "invalid" });
    expect(validateContribution({ ...good, nutrients: [{ ...good.nutrients[0], userId: "u1" }] }).ok).toBe(false);
  });
  it("text that holds a contact detail, a link or image data is refused, and the sender leaves it out", () => {
    for (const bad of ["Sugar, write to me@example.org", "Sugar https://x.example", "www.example.org", "data:image/jpeg;base64,AAAA", "Sugar, call 98765 43210", "Lic. 10012345678901"]) {
      expect(shareableText(bad), bad).toBeNull();
      expect(validateContribution({ ...good, ingredientsText: bad }).ok, bad).toBe(false);
    }
    expect(shareableText("Sugar, emulsifiers (322, 471, 476), colour (102, 110, 122, 124, 133), salt 0.5%")).not.toBeNull(); // INS lists are not phone numbers
    expect(shareableText("  ")).toBeNull();
  });
});

describe("contributionFromScan", () => {
  const product = { name: "Boost", brand: "Boost", variant: null, netQty: "500", netUnit: "g" as const, servingQty: null, servingUnit: null, piecesPerServing: null, fssaiLicence: null, barcode: "8909106018327" };
  const confirmed = rec({ nutrientId: "total_sugars", declaredValue: "31", basis: "per_100g", extractionState: "user_confirmed" });
  it("sends only confirmed per-100 packet values and product facts; market only from an FSSAI licence", () => {
    const body = contributionFromScan(product, [confirmed, rec({ nutrientId: "protein", declaredValue: "7", basis: "per_serving", extractionState: "user_confirmed" }), rec({ nutrientId: "sodium", declaredValue: "1", basis: "per_100g", extractionState: "awaiting_confirmation" })]);
    expect(body?.nutrients).toEqual([{ nutrientId: "total_sugars", value: "31", unit: "g", basis: "per_100g" }]);
    expect(body?.market).toBe("UNKNOWN");
    expect(contributionFromScan({ ...product, fssaiLicence: "1001" }, [confirmed])?.market).toBe("INDIA");
    expect(validateContribution(body).ok).toBe(true);
  });
  it("a decoded label shares its ingredients and allergens; text with a contact detail is left out, the values still go", () => {
    const row = { ...confirmed, extractionState: "awaiting_confirmation" as const };
    const pack = { ingredients: "Malted barley, sugar", allergenStatement: "Contains barley, milk", mayContainStatement: "Care: help@brand.example", vegMark: "green" as const, claims: ["Tasty"], bestBefore: "12/2027", mfgDate: "01/2027", unreadable: [] };
    const r = validateContribution(contributionFromScan(product, [row], [row], pack));
    expect(r.ok && r.row).toMatchObject({ ingredientsText: "Malted barley, sugar", allergenStatement: "Contains barley, milk", mayContainStatement: null });
    expect(JSON.stringify(r)).not.toMatch(/2027|green|Tasty|brand\.example/);
  });
  it("nothing to share without a GTIN, a pack size, a name or a confirmed value", () => {
    expect(contributionFromScan({ ...product, barcode: null }, [confirmed])).toBeNull();
    expect(contributionFromScan({ ...product, netQty: null }, [confirmed])).toBeNull();
    expect(contributionFromScan({ ...product, name: null, brand: null }, [confirmed])).toBeNull();
    expect(contributionFromScan(product, [{ ...confirmed, extractionState: "awaiting_confirmation" }])).toBeNull();
  });
});
