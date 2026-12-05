// Offline (sample-mode) comparison: replays the two REAL Open Food Facts searches captured on 2026-12-05 through the
// same deterministic pipeline as the live endpoint. Loaded only on demand; always badged "Sample — not live".
import choc from "@/lib/__fixtures__/off-v2-compare-chocolate-biscuits-india.json";
import bisc from "@/lib/__fixtures__/off-v2-compare-biscuits-india.json";
import bev from "@/lib/__fixtures__/off-v2-compare-beverage-preparations-india.json";
import choco from "@/lib/__fixtures__/off-v2-compare-chocolates-india.json";
import { compareWithCommunity, type SearchPage } from "@/lib/off/candidates";
import type { Goal } from "@/nutrition/alternatives";
import type { NutrientRecord } from "@/types/nutrition";
import type { ProductInfo } from "@/contracts";

const pages: Record<string, { body: { count: number; products: unknown[] }; capturedAt: string }> = {
  "en:chocolate-biscuits": choc,
  "en:biscuits": bisc,
  "en:beverage-preparations": bev,
  "en:chocolates": choco,
};

export async function sampleCompare(product: ProductInfo, nutrients: NutrientRecord[], goal: Goal) {
  const out = await compareWithCommunity(
    { id: `off:${product.barcode}`, name: product.name, brand: product.brand, variant: product.variant, categoryTags: product.categoryTags ?? [], nutrients },
    goal,
    [],
    async (tag) => {
      const f = pages[tag];
      return f ? ({ kind: "ok", count: f.body.count, products: f.body.products, retrievedAt: f.capturedAt, url: "sample" } satisfies SearchPage) : { kind: "not_found" };
    },
  );
  if (out.kind !== "ok") return { status: "none", reason: out.kind, candidates: [], coverage: [] };
  return {
    status: out.result.status,
    candidates: out.result.status === "ok" ? JSON.parse(JSON.stringify(out.result.candidates.slice(0, 5))) : [],
    coverage: out.coverage,
    basis: out.basis,
    categoryTag: out.categoryTag,
  };
}
