// Offline (sample-mode) resolver for the simulated bill: replays the REAL OFF records captured on 2026-12-05.
// Loaded on demand only; results are labelled "sample data".
import found from "@/lib/__fixtures__/off-v3.6-product-found.json";
import noNutrition from "@/lib/__fixtures__/off-v3.6-product-no-nutrition.json";
import boost from "@/lib/__fixtures__/off-v3.6-product-boost.json";
import dairyMilk from "@/lib/__fixtures__/off-v3.6-product-dairymilk.json";
import choc from "@/lib/__fixtures__/off-v2-compare-chocolate-biscuits-india.json";
import bisc from "@/lib/__fixtures__/off-v2-compare-biscuits-india.json";
import { mapProductV36, mapSearchProduct } from "@/lib/off/mapper";
import type { Lookup } from "@/retail/basket";
import { ESSENTIALS } from "@/nutrition/essentials";

export function sampleRetailLookup(code: string): Lookup {
  for (const f of [found, noNutrition, boost, dairyMilk] as { body: unknown; capturedAt: string }[]) {
    if ((f.body as { product?: { code?: string } }).product?.code !== code) continue;
    const m = mapProductV36(f.body, f.capturedAt);
    if (m.kind === "unrecognised_schema" || !m.data) return { k: "unidentified" };
    if (!m.data.nutrients.some((n) => n.declaredValue !== null)) return { k: "no_nutrition", product: m.data.product };
    return { k: "nutrition", product: m.data.product, nutrients: m.data.nutrients, missing: m.data.missingEssentials, source: "sample" };
  }
  const raw = [...choc.body.products, ...bisc.body.products].find((p) => (p as { code?: string }).code === code);
  const c = raw ? mapSearchProduct(raw, choc.capturedAt) : null;
  if (!c) return { k: "unidentified" };
  return {
    k: "nutrition",
    product: { name: c.name, brand: c.brand, variant: c.variant, netQty: c.netQty, netUnit: c.netUnit, servingQty: c.servingQty, servingUnit: c.servingUnit, piecesPerServing: null, fssaiLicence: null, barcode: code, dataSource: "open_food_facts", retrievedAt: choc.capturedAt },
    nutrients: c.nutrients,
    missing: ESSENTIALS.filter((id) => !c.nutrients.some((n) => n.nutrientId === id && n.declaredValue !== null)),
    source: "sample",
  };
}
