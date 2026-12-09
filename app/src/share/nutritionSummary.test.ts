import { describe, expect, it } from "vitest";
import { homemadeRecords } from "@/family/homemade";
import { nutritionSummary, whatsappLink } from "./nutritionSummary";
import type { ProductInfo } from "@/contracts";

const product = { brand: "Acme", name: "Oats", variant: null, servingQty: null, servingUnit: null } as unknown as ProductInfo;
const records = homemadeRecords("x", { energy: "120", added_sugars: "0" }, "serving", "2026-12-09T00:00:00.000Z");

describe("WhatsApp nutrition summary", () => {
  it("keeps zero, states missing values as missing and carries the footer", () => {
    const text = nutritionSummary({ product, nutrients: records }, { kind: "servings", count: "1" }, "en");
    expect(text).toContain("Acme Oats");
    expect(text).toMatch(/Added sugars: 0(\.0)? g/);
    expect(text).toContain("Protein: not declared");
    expect(text).toContain("not medical advice");
  });
  it("leaves unconfirmed values out", () => {
    const pending = records.map((r) => (r.nutrientId === "energy" ? { ...r, extractionState: "awaiting_confirmation" as const } : r));
    const text = nutritionSummary({ product, nutrients: pending }, { kind: "servings", count: "1" }, "en");
    expect(text).toContain("Energy: not confirmed, left out");
    expect(text).not.toContain("120");
  });
  it("is available in Kannada and encodes into the link", () => {
    const text = nutritionSummary({ product, nutrients: records }, { kind: "servings", count: "1" }, "kn");
    expect(text).toMatch(/[\u0C80-\u0CFF]/);
    expect(whatsappLink(text).startsWith("https://wa.me/?text=")).toBe(true);
  });
});
