// Live-mode API stubs built from REAL captured records (no invented data): OFF v3.6 Boost and Dairy Milk records
// through the project's own strict mapper, and the captured Glucon-D community record.
import type { Page, Route } from "@playwright/test";
import { mergeLayers, toPayload } from "../../src/lib/nutrition-resolver/merger";
import { getMissingRequiredFields } from "../../src/lib/nutrition-resolver/schema";
import { productView } from "../../src/lib/nutrition-resolver/view";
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
const store = (code: string) => /^2\d/.test(code) && code.length === 13;
const notFound = (code: string) => ({ status: 404, body: { error: { code: "not_found" }, discovery: { storeInternal: store(code) } } });

/** What /api/products/resolve answers for the same recorded data, through the real merge code. */
export function resolvedBody(code: string, mode: "ok" | "404" | "503" = "ok") {
  const b = LIVE[code] as any; // eslint-disable-line @typescript-eslint/no-explicit-any
  if (mode === "503") return { status: "ok", next: "capture_label", retry: true, web: "off", missing: [], view: null, payload: null, first: false, discovery: { status: 503, body: { error: { code: "service_unavailable" } } } };
  if (mode === "404" || !b) return { status: "ok", next: "capture_label", retry: false, web: "off", missing: [], view: null, payload: null, first: !store(code), discovery: notFound(code) };
  const merged = mergeLayers([{ layer: 2, origin: "open_food_facts", product: b.product, nutrients: b.nutrients, ingredients: b.ingredients ?? null, allergenTags: b.allergenTags, tracesTags: b.tracesTags }]);
  const payload = toPayload(merged, code)!;
  const missing = getMissingRequiredFields(payload);
  return { status: "ok", next: missing.length ? "optional_label" : "none", retry: false, web: "not_needed", missing, view: productView(merged), payload, first: false, discovery: { status: 200, body: b } };
}

/** Route the barcode APIs (the resolver, and the older route retail and WhatsApp still use): per-call modes let a test fail first and succeed on retry. */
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
  await page.route("**/api/products/resolve", async (route: Route) => {
    calls++;
    const mode = queue ? (queue.shift() ?? "ok") : (modes as Mode);
    if (maxDelayMs) await new Promise((r) => setTimeout(r, Math.floor(Math.random() * maxDelayMs)));
    if (mode === "offline") return route.abort("internetdisconnected");
    if (mode === "hang") return;
    // 429: our own limiter refused the request. 503: the route answered, and says a source was down.
    if (mode === "429") return route.fulfill({ status: 429, contentType: "application/json", body: JSON.stringify({ error: { code: "rate_limited" } }) });
    return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(resolvedBody(route.request().postDataJSON().barcode, mode)) });
  });
  return () => calls;
}

export async function typeBarcode(page: Page, code: string) {
  await page.getByLabel(/type the barcode/i).fill(code);
  await page.getByRole("button", { name: "Find" }).click();
}
