// The team's physical demo packs, on REAL Open Food Facts data captured 2026-12-05 (offline replay = live answer).
import { describe, expect, it } from "vitest";
import { sampleBarcodeView } from "../src/fixtures";
import { sampleCompare } from "../src/fixtures/sampleCompare";
import { sampleRetailLookup } from "../src/fixtures/sampleRetail";

const open = (code: string) => {
  const v = sampleBarcodeView(code);
  if (v.k !== "product") throw new Error(`no sample for ${code}`);
  return v.current;
};

describe("demo packs (offline replay of real records)", () => {
  it("Boost: complete record; Compare 'More protein' → Horlicks above 7.5 g", async () => {
    const b = open("8909106018327");
    expect(b.product.name).toBe("Boost");
    const r = await sampleCompare(b.product, b.nutrients, "protein");
    expect(r.status).toBe("ok");
    expect(r.candidates[0].goal.original.display).toBe("7.5 g");
    expect(r.candidates[0].product.brand).toMatch(/Horlicks/);
    for (const c of r.candidates) expect(Number(c.goal.alternative.value)).toBeGreaterThan(7.5);
  });
  it("Dairy Milk: malformed tag skipped → chocolates · India; 'Less sugar' finds much lower-sugar options", async () => {
    const d = open("7622202818332");
    expect(d.product.name).toBeNull(); // the community record has no name — shown honestly, never invented
    const r = await sampleCompare(d.product, d.nutrients, "total_sugars");
    expect(r.status).toBe("ok");
    expect(r.categoryTag).toBe("en:chocolates");
    expect(r.candidates[0].goal.original.display).toBe("58.9 g");
    expect(Number(r.candidates[0].goal.alternative.value)).toBeLessThan(5);
  });
  it("Frooti is not in the recorded data → unidentified (the photograph fallback)", () => {
    expect(sampleBarcodeView("8902579000738")).toEqual({ k: "not_found" });
    expect(sampleRetailLookup("8902579000738")).toEqual({ k: "unidentified" });
  });
});
