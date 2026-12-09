// What the screens build must pass the same schema the server enforces — including long community text.
import { describe, expect, it } from "vitest";
import type { CurrentProduct } from "@/components/AppState";
import { rec } from "@/nutrition/testkit";
import { TrustRequestZ } from "@/trust/request";
import { trustRequest } from "@/trust/fromScan";
import { sideFromScan } from "./build";
import { SideZ } from "./snapshot";

const long = "x".repeat(400);
const scan: CurrentProduct = {
  scanId: "off:8901063139374",
  product: { name: long, brand: long, variant: "60 g", netQty: "60", netUnit: "g", servingQty: null, servingUnit: null, piecesPerServing: null, fssaiLicence: null, barcode: "8901063139374", dataSource: "open_food_facts", categoryTags: [`en:${long}`] },
  nutrients: [
    { ...rec({ basis: "per_serving" }), id: "row-1", modelConfidence: 0.9 },
    rec({ basis: "per_100g", declaredValue: "40" }),
  ],
  allergenTags: [long],
  ingredients: "y".repeat(9000),
};

describe("comparison sides and trust requests", () => {
  it("a side is accepted by the saved schema, one value per nutrient, without internals", () => {
    const side = sideFromScan(scan);
    expect(SideZ.safeParse(side).success).toBe(true);
    expect(side.nutrients).toHaveLength(1);
    expect(side.nutrients[0]).toMatchObject({ basis: "per_100g", declaredValue: "40" });
    expect(JSON.stringify(side)).not.toMatch(/modelConfidence|row-1/);
    expect(side.variant).toBeNull(); // Open Food Facts keeps pack text there, not a variant
  });
  it("a database product opened without a scanned barcode is the user's pick, never the pack's barcode", () => {
    const req = trustRequest(scan, null);
    expect(TrustRequestZ.safeParse(req).success).toBe(true);
    expect(req.barcode).toBeNull();
    expect(req.confirmed).toEqual({ source: "open_food_facts", sourceId: "8901063139374", barcode: "8901063139374" });
    expect(req.current.labelConfirmed).toBe(false);
  });
});
