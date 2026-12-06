import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { SAMPLE_CATALOGUE } from "@/fixtures";
import { buildBarcodeEntry, buildPhotoEntry, buildSearchEntry, normalizeQuery, ProductEntryZ, type PhotoImageMeta } from "./entry";

const id = "6f1c2b9e-1a4d-4c3e-8b7a-2d5e9f0a1b3c";
const at = "2026-12-06T10:00:00.000Z";
const base = { entryId: id, capturedAt: at };
const barcode = (o: object = {}) => ({ method: "barcode", ...base, code: "8909106018327", source: "typed", detectedFormat: null, reader: null, check: "gtin", symbology: "ean13", ...o });
const img = (slot: string, o: object = {}): PhotoImageMeta =>
  ({
    slot,
    localRef: `ref-${slot}`,
    original: { type: "image/jpeg", bytes: 3_000_000 },
    prepared: { type: "image/jpeg", bytes: 400_000, width: 1568, height: 1176 },
    qualityVersion: "QUALITY_V1",
    warnings: [],
    userAcceptedWarnings: false,
    ...o,
  }) as PhotoImageMeta;
const photo = (images: unknown[], o: object = {}) => ({ method: "photo", ...base, linkedBarcode: null, images, ...o });
const search = (o: object = {}) => ({ method: "search", ...base, query: "boost", selectedCatalogueId: id, resultCount: 3, hasMore: false, sample: false, ...o });
const ok = (v: unknown) => ProductEntryZ.safeParse(v).success;

describe("ProductEntryZ accepts valid entries", () => {
  it("typed GTIN, camera GTIN, store code, photo and search", () => {
    expect(ok(barcode())).toBe(true);
    expect(ok(barcode({ source: "camera", detectedFormat: "ean_13", reader: "native" }))).toBe(true);
    expect(ok(barcode({ code: "2012345000009", check: "store_internal", symbology: null }))).toBe(true);
    expect(ok(photo([img("nutrition"), img("front"), img("ingredients")]))).toBe(true);
    expect(ok(search())).toBe(true);
  });
});

describe("barcode entries cannot contradict checkBarcode", () => {
  it.each([
    ["bad check digit marked gtin", barcode({ code: "8909106018328" })],
    ["prefix-20 code marked gtin", barcode({ code: "2012345000009", symbology: "ean13" })],
    ["wrong symbology", barcode({ symbology: "upca" })],
    ["camera entry without reader", barcode({ source: "camera", detectedFormat: "ean_13", reader: null })],
    ["typed entry carrying a detected format", barcode({ detectedFormat: "ean_13" })],
    ["camera store-internal code", barcode({ source: "camera", detectedFormat: "ean_13", reader: "zxing", code: "2012345000009", check: "store_internal", symbology: null })],
  ])("rejects %s", (_n, v) => expect(ok(v)).toBe(false));
});

describe("photo entries", () => {
  it.each([
    ["duplicate slot", photo([img("nutrition"), img("nutrition", { localRef: "other" })])],
    ["duplicate reference", photo([img("nutrition"), img("front", { localRef: "ref-nutrition" })])],
    ["4 images", photo([img("nutrition"), img("front"), img("ingredients"), img("front", { localRef: "x" })])],
    ["no nutrition slot", photo([img("front")])],
    ["accepted warnings with none present", photo([img("nutrition", { userAcceptedWarnings: true })])],
    ["linked barcode that is invalid", photo([img("nutrition")], { linkedBarcode: "8909106018328" })],
  ])("rejects %s", (_n, v) => expect(ok(v)).toBe(false));
  it("accepts accepted warnings when a warning exists", () => {
    expect(ok(photo([img("nutrition", { warnings: ["blur"], userAcceptedWarnings: true })]))).toBe(true);
  });
  it("buildPhotoEntry returns null for an invalid set", () => {
    expect(buildPhotoEntry([img("front")], null)).toBeNull();
    expect(buildPhotoEntry([img("nutrition")], null)?.method).toBe("photo");
  });
});

describe("search entries", () => {
  it.each([
    ["no selected product", search({ selectedCatalogueId: undefined })],
    ["not a uuid", search({ selectedCatalogueId: "abc" })],
    ["resultCount 0", search({ resultCount: 0 })],
    ["unnormalised query", search({ query: "  boost  " })],
    ["one-character query", search({ query: "b" })],
  ])("rejects %s", (_n, v) => expect(ok(v)).toBe(false));
  it("buildSearchEntry is null when the picked product was not in the results", () => {
    expect(buildSearchEntry("boost", [{ id }], { id: "00000000-0000-4000-8000-000000000009" }, { hasMore: false, sample: false })).toBeNull();
    expect(buildSearchEntry("  boost ", [{ id }], { id }, { hasMore: false, sample: false })?.query).toBe("boost");
  });
  it("the sample catalogue ids are valid selectedCatalogueIds", () => {
    for (const p of SAMPLE_CATALOGUE) expect(buildSearchEntry("sample", [p], p, { hasMore: false, sample: true }), p.id).not.toBeNull();
  });
});

describe("normalizeQuery", () => {
  it("collapses whitespace, trims, caps at 60 and is idempotent", () => {
    expect(normalizeQuery("  a \t b\n c ")).toBe("a b c");
    expect(normalizeQuery("x".repeat(80))).toHaveLength(60);
    fc.assert(fc.property(fc.string(), (s) => normalizeQuery(normalizeQuery(s)) === normalizeQuery(s)));
  });
});

describe("buildBarcodeEntry (property)", () => {
  it("for any digit string it returns null or an entry that passes the schema", () => {
    fc.assert(
      fc.property(fc.stringMatching(/^\d{0,16}$/), fc.constantFrom("camera", "typed"), (digits, source) => {
        const e = buildBarcodeEntry(digits, source, source === "camera" ? { format: "ean_13", reader: "native" } : undefined);
        return e === null || ok(e);
      }),
    );
  });
  it("a camera entry needs a detection; a bad check digit never yields an entry", () => {
    expect(buildBarcodeEntry("8909106018327", "camera")).toBeNull();
    expect(buildBarcodeEntry("8909106018328", "typed")).toBeNull();
    expect(buildBarcodeEntry("8909 1060-18327", "typed")?.code).toBe("8909106018327");
  });
});
