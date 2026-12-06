import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { resolveProduct } from "./productName";
import { mapProductV36 } from "./off/mapper";

const off = { name: null, brand: null, variant: null, dataSource: "open_food_facts" as const };

describe("resolveProduct", () => {
  it("record name wins over a user name", () => {
    const r = resolveProduct({ ...off, name: "Boost", brand: "Horlicks" }, "Something else");
    expect([r.label, r.nameSource]).toEqual(["Horlicks Boost", "record"]);
  });
  it("uses the user-confirmed name when the record has none", () => {
    const r = resolveProduct(off, "Dairy Milk");
    expect([r.label, r.nameSource, r.name]).toEqual(["Dairy Milk", "user", "Dairy Milk"]);
  });
  it("OCR name on a photo product is kept and labelled ocr", () => {
    const r = resolveProduct({ name: "Frooti", brand: null, variant: null, dataSource: "package_photo" });
    expect([r.label, r.nameSource, r.valuesSource]).toEqual(["Frooti", "ocr", "photo"]);
  });
  it("placeholder only when nothing is known, separated by meaning", () => {
    expect(resolveProduct(off).label).toBe("Name not in record");
    expect(resolveProduct({ ...off, dataSource: "package_photo" }).label).toBe("Product name not in the photo");
    expect(resolveProduct(off, "   ").nameSource).toBe("none");
  });
});

describe("every captured OFF fixture", () => {
  const dir = join(__dirname, "__fixtures__");
  for (const f of readdirSync(dir).filter((x) => x.startsWith("off-v3.6-product-"))) {
    it(`${f}: label is never empty or garbage`, () => {
      const raw = JSON.parse(readFileSync(join(dir, f), "utf8"));
      const m = mapProductV36(raw.response?.body ?? raw.body ?? raw, "2026-01-01T00:00:00Z");
      const p = m.kind === "unrecognised_schema" ? null : m.data?.product;
      if (!p) return;
      for (const u of [null, "My name"]) {
        const r = resolveProduct({ ...p, dataSource: "open_food_facts" }, u);
        expect(r.label).toMatch(/\S/);
        expect(r.label).not.toMatch(/undefined|null|NaN|\[object/);
        if (u && !r.name) throw new Error("user name lost");
        if (u && r.nameSource !== "record") expect(r.label).toBe(u);
      }
    });
  }
});
