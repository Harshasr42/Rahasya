// TC-ALT-01: seeded values equal both transcriptions; any mismatch blocks seeding — doc 04 §2, §7.
import { describe, expect, it } from "vitest";
import { buildCatalogue, diffSheets, parseCsv, parseSheet, SHEET_COLUMNS } from "./sheets";

const header = SHEET_COLUMNS.join(",");
const line = (o: Partial<Record<(typeof SHEET_COLUMNS)[number], string>>) =>
  SHEET_COLUMNS.map((c) => {
    const v = o[c] ?? "";
    return /[",\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v;
  }).join(",");
const base = {
  product_key: "P1",
  name: "Test biscuit",
  brand: "Brand",
  variant: "Classic 150 g",
  net_qty: "150",
  net_unit: "g",
  category: "biscuits",
  serving_qty: "30",
  serving_unit: "g",
  ingredients: 'Wheat flour, sugar, "edible" oil',
  allergens_declared: "Contains wheat",
  transcribed_on: "2026-12-05",
};
const sheet = (transcriber: string, sugar = "24.5") =>
  [
    header,
    line({ ...base, transcriber, nutrient_id: "total_sugars", printed_name: "Total Sugars", value: sugar, unit: "g", basis: "per_100g" }),
    line({ ...base, transcriber, nutrient_id: "added_sugars", printed_name: "Added Sugars", basis: "per_100g", unavailable_reason: "not_declared" }),
  ].join("\r\n");

describe("catalogue sheets", () => {
  it("parses quoted CSV fields with commas and quotes", () => {
    expect(parseCsv('a,"b, c","d ""e"""\n1,2,3')).toEqual([["a", "b, c", 'd "e"'], ["1", "2", "3"]]);
  });
  it("TC-ALT-01 seeded values equal both transcriptions", () => {
    const a = parseSheet(sheet("Voice"));
    const b = parseSheet(sheet("Pipe"));
    const [p] = buildCatalogue(a, b);
    expect(p).toMatchObject({ evidence_status: "double_transcribed", transcriber_a: "Voice", transcriber_b: "Pipe", ingredients: base.ingredients });
    expect(p.nutrients).toEqual([
      { nutrient_id: "total_sugars", printed_name: "Total Sugars", declared_value: "24.5", declared_unit: "g", basis: "per_100g", unavailable_reason: null },
      { nutrient_id: "added_sugars", printed_name: "Added Sugars", declared_value: null, declared_unit: null, basis: "per_100g", unavailable_reason: "not_declared" },
    ]);
    for (const n of p.nutrients) {
      const ra = a.find((r) => r.nutrient_id === n.nutrient_id)!;
      const rb = b.find((r) => r.nutrient_id === n.nutrient_id)!;
      expect(n.declared_value ?? "").toBe(ra.value);
      expect(n.declared_value ?? "").toBe(rb.value);
    }
  });
  it("any mismatch is listed and blocks seeding", () => {
    const a = parseSheet(sheet("Voice"));
    const b = parseSheet(sheet("Pipe", "25.4"));
    expect(diffSheets(a, b)).toEqual([{ key: "P1|total_sugars|per_100g", column: "value", a: "24.5", b: "25.4" }]);
    expect(() => buildCatalogue(a, b)).toThrow(/disagree/);
  });
  it("the same transcriber twice is refused", () => {
    expect(() => buildCatalogue(parseSheet(sheet("Voice")), parseSheet(sheet("Voice")))).toThrow(/two different/);
  });
});
