// Live-mode API stubs built from REAL captured records (no invented data): OFF v3.6 Boost and Dairy Milk records
// through the project's own strict mapper, and the captured Glucon-D community record.
import type { Page, Route } from "@playwright/test";
import { mapProductV36 } from "../../src/lib/off/mapper";
import boost from "../../src/lib/__fixtures__/off-v3.6-product-boost.json";
import dairy from "../../src/lib/__fixtures__/off-v3.6-product-dairymilk.json";
import glucon from "../../src/lib/__fixtures__/rahasya-compare-candidate-glucond.json";

function body(raw: unknown, code: string) {
  const m = mapProductV36(raw, "2026-12-05T22:00:00Z");
  if (m.kind === "unrecognised_schema" || !m.data) throw new Error("fixture did not map");
  const d = m.data;
  return { status: m.kind, reason: null, cached: false, product: d.product, nutrients: d.nutrients, missingEssentials: d.missingEssentials, countriesTags: d.countriesTags, ingredients: d.ingredients, discovery: { match: "exact_barcode", scannedCode: code, matchedCode: code, storeInternal: false, attempts: [] } };
}
const g = glucon.product as unknown as { name: string; brand: string; variant: string; netQty: string; netUnit: string; barcode: string; ingredients: string; nutrients: unknown[] };

export const LIVE: Record<string, unknown> = {
  "8909106018327": body((boost as { body: unknown }).body, "8909106018327"),
  "7622202818332": body((dairy as { body: unknown }).body, "7622202818332"),
  "8901542016226": {
    status: "ok",
    reason: null,
    cached: false,
    product: { name: g.name, brand: g.brand, variant: g.variant, netQty: g.netQty, netUnit: g.netUnit, barcode: g.barcode, servingQty: null, servingUnit: null, piecesPerServing: null, fssaiLicence: null, dataSource: "open_food_facts", retrievedAt: "2026-12-05T23:45:31.842Z" },
    nutrients: g.nutrients,
    missingEssentials: [],
    countriesTags: ["en:india"],
    ingredients: g.ingredients,
  },
};

export type Mode = "ok" | "404" | "429" | "503" | "offline" | "hang";
/** Route the barcode API: per-call modes let a test fail first and succeed on retry. */
export async function stubBarcode(page: Page, modes: Mode[] | Mode = "ok", maxDelayMs = 0) {
  const queue = Array.isArray(modes) ? [...modes] : null;
  let calls = 0;
  await page.route("**/api/products/barcode/**", async (route: Route) => {
    calls++;
    const mode = queue ? (queue.shift() ?? "ok") : (modes as Mode);
    if (maxDelayMs) await new Promise((r) => setTimeout(r, Math.floor(Math.random() * maxDelayMs)));
    const code = route.request().url().split("/").pop()!;
    if (mode === "offline") return route.abort("internetdisconnected");
    if (mode === "hang") return; // never answers (the user cancels)
    if (mode === "429") return route.fulfill({ status: 429, contentType: "application/json", body: JSON.stringify({ error: { code: "rate_limited" } }) });
    if (mode === "503") return route.fulfill({ status: 503, contentType: "application/json", body: JSON.stringify({ error: { code: "service_unavailable" } }) });
    const b = LIVE[code];
    if (mode === "404" || !b) return route.fulfill({ status: 404, contentType: "application/json", body: JSON.stringify({ error: { code: "not_found" }, discovery: { storeInternal: /^2\d/.test(code) && code.length === 13 } }) });
    return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(b) });
  });
  return () => calls;
}

export async function typeBarcode(page: Page, code: string) {
  await page.getByLabel(/type the barcode/i).fill(code);
  await page.getByRole("button", { name: "Find" }).click();
}
