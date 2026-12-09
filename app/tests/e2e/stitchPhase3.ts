// Data for the three Phase 3 screens, using the figures drawn in the Stitch export (per 30 g). APIs are stubbed.
import type { Page } from "@playwright/test";
import { rec } from "../../src/nutrition/testkit";
import { findAlternatives } from "../../src/nutrition/alternatives";
import type { Side, Snapshot } from "../../src/saved/snapshot";
import type { CatalogueProduct } from "../../src/types/catalogue";
import type { NutrientId, NutrientRecord } from "../../src/types/nutrition";

const values = (v: Partial<Record<NutrientId, string>>, over: Partial<NutrientRecord> = {}) =>
  Object.entries(v).map(([id, x]) => rec({ nutrientId: id as NutrientId, declaredValue: x, declaredUnit: id === "energy" ? "kcal" : id === "sodium" ? "mg" : "g", basis: "per_serving", servingQty: "30", servingUnit: "g", ...over }));

const CURRENT = { energy: "118", protein: "3.4", carbohydrate: "21.8", total_sugars: "4.3", added_sugars: "2.7", fibre: "2.3", total_fat: "1.6", saturated_fat: "0.4", sodium: "63" };
const OATS = { energy: "117", protein: "3.8", carbohydrate: "20.1", total_sugars: "0.3", fibre: "3.0", total_fat: "2.1", saturated_fat: "0.4", sodium: "2" };
const MUESLI = { total_sugars: "1.4", protein: "4.1", fibre: "3.2", saturated_fat: "0.6", sodium: "18" };
const TRUSTED = { source: "catalogue_double_transcription" as const, evidenceStatus: "double_transcribed" as const };

export const SLURRP = {
  scanId: "5c3a0000-0000-4000-8000-000000000001",
  product: { name: "Slurrp Farm Millet Breakfast Cereal", brand: "Slurrp Farm", variant: "Original", netQty: "300", netUnit: "g", servingQty: "30", servingUnit: "g", piecesPerServing: null, fssaiLicence: null, dataSource: "package_photo", category: "breakfast-cereals" },
  nutrients: values(CURRENT),
};

const product = (id: string, brand: string, name: string, v: Partial<Record<NutrientId, string>>): CatalogueProduct => ({
  id, name, brand, variant: "Plain", netQty: "400", netUnit: "g", barcode: null, category: "breakfast-cereals", servingQty: "30", servingUnit: "g", ingredients: "Whole grains", allergensDeclared: "gluten",
  fssaiLicence: null, evidenceStatus: "double_transcribed", lastVerifiedAt: new Date().toISOString().slice(0, 10), recallStatus: "not_checked_by_app", nutrients: values(v, TRUSTED), isSample: false,
});
const CATALOGUE = [product("a0000000-0000-4000-8000-000000000001", "Quaker", "Quaker Plain Rolled Oats", OATS), product("a0000000-0000-4000-8000-000000000002", "True Elements", "Unsweetened Millet & Seeds Muesli", MUESLI)];

const side = (ref: string, brand: string, name: string, v: Partial<Record<NutrientId, string>>, source: Side["source"], confirmed = false): Side => ({
  ref, brand, name, variant: null, barcode: null, source, confirmed, retrievedAt: new Date().toISOString(), lastModified: null, categories: ["breakfast-cereals"], allergens: null, ingredients: null, nutrients: values(v, source === "packet" ? {} : TRUSTED),
});
const ORIGINAL = side(SLURRP.scanId, "Slurrp Farm", "Slurrp Farm Millet Breakfast Cereal", CURRENT, "packet", true);
const snapshot = (alternative: Snapshot["alternative"]): Snapshot => ({ v: 1, sample: false, goal: "total_sugars", portion: { value: "30", unit: "g" }, original: ORIGINAL, alternative });
export const COMPARISON = snapshot(side(CATALOGUE[0].id, "Quaker", CATALOGUE[0].name, OATS, "rahasya_catalogue") as Snapshot["alternative"]);
const SAVED = [
  { id: "b0000000-0000-4000-8000-000000000001", snapshot: COMPARISON, savedAt: "2026-12-07T09:00:00.000Z", feedback: null },
  { id: "b0000000-0000-4000-8000-000000000002", snapshot: snapshot(side("8900000000001", "True Elements", CATALOGUE[1].name, MUESLI, "open_food_facts") as Snapshot["alternative"]), savedAt: "2026-12-05T09:00:00.000Z", feedback: null },
];

export async function stubPhase3(page: Page) {
  await page.addInitScript(() => {
    const real = Storage.prototype.getItem;
    Storage.prototype.getItem = function (key: string) {
      if (/^sb-.*-auth-token$/.test(key)) return JSON.stringify({ access_token: "e2e", refresh_token: "e2e", token_type: "bearer", expires_in: 3600, expires_at: Math.floor(Date.now() / 1000) + 3600, user: { id: "u", aud: "authenticated" } });
      return real.call(this, key);
    };
  });
  const ok = (body: unknown) => ({ status: 200, contentType: "application/json", body: JSON.stringify(body) });
  await page.route("**/api/catalogue", (r) => r.fulfill(ok({ products: CATALOGUE })));
  await page.route("**/api/list", (r) => r.fulfill(ok({ items: [] })));
  await page.route("**/api/saved", (r) => r.fulfill(ok({ items: SAVED })));
  await page.route("**/api/alternatives", (r) =>
    r.fulfill(ok(findAlternatives({ original: { id: SLURRP.scanId, name: SLURRP.product.name, brand: SLURRP.product.brand, variant: "Original", category: "breakfast-cereals", nutrients: SLURRP.nutrients }, catalogue: CATALOGUE, goal: "total_sugars", portion: { value: "30", unit: "g" } }))),
  );
}
