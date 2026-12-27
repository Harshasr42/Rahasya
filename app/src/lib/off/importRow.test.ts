// Bulk export row → cache row. The raw row is untrusted; the rules are the live lookup's own (readOffBody).
import { describe, expect, it } from "vitest";
import fc from "fast-check";
import found from "../__fixtures__/off-v3.6-product-found.json";
import { deltaFile, importRow } from "./importRow";
import { createBarcodeLookup } from "./lookup";

const AT = "2026-12-26T06:49:04.000Z";
type Raw = Record<string, unknown> & { nutrition: { input_sets: { nutrients: Record<string, Record<string, unknown>> }[] } };
const raw = (over: Record<string, unknown> = {}) => ({ ...structuredClone(found.body.product), ...over }) as unknown as Raw;
const imported = (r: unknown) => {
  const out = importRow(r, AT);
  if (out.kind !== "row") throw new Error(JSON.stringify(out));
  return out.row;
};
const data = (r: unknown) => {
  const p = imported(r).payload;
  if (p.kind === "not_found" || !p.data) throw new Error("no data");
  return p.data;
};
const value = (r: unknown, id: string) => data(r).nutrients.find((n) => n.nutrientId === id)?.declaredValue;

describe("row mapping", () => {
  it("gives exactly what the live lookup caches, plus source, licence and the date of the data", async () => {
    const saved: unknown[] = [];
    const lookup = createBarcodeLookup(
      () => ({ baseUrl: "https://world.openfoodfacts.net", contactEmail: "team@example.org", appVersion: "0.1.0" }),
      { fetch: (async () => new Response(JSON.stringify(found.body))) as unknown as typeof fetch, sleep: async () => {}, now: () => new Date(AT), allow: async () => true, random: () => 0 },
      { get: async () => undefined, set: async (_k, v) => void saved.push(v) },
    );
    await lookup("8901063139374");
    const row = imported(raw());
    expect(row.payload).toEqual({ ...(saved[0] as object), licence: "ODbL-1.0" });
    expect(row).toMatchObject({ source: "open_food_facts", key: "8901063139374", retrieved_at: AT, api_version: "v3.6" });
    expect(row.source_last_modified).toBe(new Date(found.body.product.last_modified_t * 1000).toISOString());
    expect(data(raw()).product.retrievedAt).toBe(AT);
  });
  it("a missing value stays missing, never 0; a real 0 stays 0", () => {
    const r = raw();
    delete r.nutrition.input_sets[0].nutrients.sugars;
    r.nutrition.input_sets[0].nutrients.fat = { value: 0, value_string: "0", unit: "g" };
    expect(value(r, "total_sugars")).toBeNull();
    expect(value(r, "total_fat")).toBe("0");
  });
  it("no nutrition → incomplete with no nutrients, and the allergens are still kept", () => {
    const r = raw({ nutrition: {}, allergens_tags: ["en:milk"] });
    expect(imported(r).payload).toMatchObject({ kind: "incomplete", reason: "no_packaging_nutrition", data: { nutrients: [], allergenTags: ["en:milk"] } });
  });
});

describe("allergen and trace tags", () => {
  it("any list passes through unchanged and in order", () => {
    fc.assert(
      fc.property(fc.array(fc.string()), fc.array(fc.string()), (allergens_tags, traces_tags) => {
        const d = data(raw({ allergens_tags, traces_tags }));
        expect(d.allergenTags).toEqual(allergens_tags);
        expect(d.tracesTags).toEqual(traces_tags);
      }),
    );
  });
  it.each([["en:milk"], ["en:milk", null], ["en:milk", 5]].flatMap((bad, i) => [["allergens_tags", i ? bad : "en:milk"], ["traces_tags", i ? bad : "en:milk"]] as const))("damaged %s %j → whole row rejected, never imported without its tags", (field, bad) => {
    expect(importRow(raw({ [field]: bad }), AT)).toEqual({ kind: "rejected", reason: "unreadable" });
  });
});

describe("bad rows", () => {
  it.each([null, 7, "x", [], {}])("%j → not imported", (r) => expect(importRow(r, AT).kind).not.toBe("row"));
  it.each([
    ["not an object", null, "bad_row"],
    ["damaged countries", raw({ countries_tags: "en:india" }), "bad_row"],
    ["no barcode", raw({ code: undefined }), "bad_row"],
    ["text barcode", raw({ code: "12ab" }), "bad_row"],
    ["wrong check digit", raw({ code: "8901063139375" }), "invalid_barcode"],
    ["not food", raw({ product_type: "beauty" }), "not_food"],
    ["old format", raw({ schema_version: 1002 }), "format_1002"],
    ["no format", raw({ schema_version: undefined }), "format_none"],
    ["newer format", raw({ schema_version: 1005 }), "format_1005"],
    ["text format", raw({ schema_version: "1004; x" }), "format_none"],
    ["damaged nutrition", raw({ nutrition: { input_sets: "x" } }), "unreadable"],
  ])("%s", (_n, r, reason) => expect(importRow(r, AT)).toEqual({ kind: "rejected", reason }));
  it("no nutrition, ingredients or tags → rejected, so the live lookup stays in charge of it", () => {
    const bare = { nutrition: {}, ingredients_text: " ", allergens_tags: [], traces_tags: undefined };
    expect(importRow(raw(bare), AT)).toEqual({ kind: "rejected", reason: "empty" });
    for (const one of [{ ingredients_text: "Rice" }, { allergens_tags: ["en:milk"] }, { traces_tags: ["en:nuts"] }]) expect(importRow(raw({ ...bare, ...one }), AT).kind).toBe("row");
  });
  it.each(["a\u0000b", "a\ud800b"])("text the database cannot store (%j) → that row is rejected, not the batch", (t) => expect(importRow(raw({ product_name: t }), AT)).toEqual({ kind: "rejected", reason: "unstorable_text" }));
  it("not tagged India → skipped", () => {
    expect(importRow(raw({ countries_tags: ["en:france"] }), AT)).toEqual({ kind: "skipped" });
    expect(importRow(raw({ countries_tags: undefined }), AT)).toEqual({ kind: "skipped" });
  });
});

describe("daily file names", () => {
  it("a real name gives the date of its last change", () =>
    expect(deltaFile("openfoodfacts_products_1798180814_1798267344.json.gz")).toEqual({ name: "openfoodfacts_products_1798180814_1798267344.json.gz", date: new Date(1798267344_000).toISOString() }));
  it.each(["", "../x.json.gz", "https://evil.example/a.json.gz", "openfoodfacts_products_1_2.json.gz", "openfoodfacts_products_1798180814_1798267344.json.gz?x", "openfoodfacts_products_1798180814_1798267344.json.gz\n"])("%j is refused", (n) => expect(deltaFile(n)).toBeNull());
});
