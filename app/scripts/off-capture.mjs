// Captures REAL Open Food Facts staging responses as test fixtures (docs/open-food-facts.md).
// Run:  node --env-file=.env.local scripts/off-capture.mjs
// Reads OFF_CONTACT_EMAIL (set by the team) for the required User-Agent; the address is redacted in saved fixtures.
// Read-only GET requests to staging (world.openfoodfacts.net, documented basic auth off:off). ~7 requests total.
import { mkdirSync, writeFileSync } from "node:fs";

const base = process.env.OFF_BASE_URL || "https://world.openfoodfacts.net";
const email = process.env.OFF_CONTACT_EMAIL;
if (!email) {
  console.error("OFF_CONTACT_EMAIL is not set in .env.local — refusing to call Open Food Facts without a contact.");
  process.exit(1);
}
const UA = `RAHASYA/0.1.0 (${email})`;
const out = new URL("../src/lib/__fixtures__/", import.meta.url);
mkdirSync(out, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function get(name, path) {
  const url = new URL(path, base).toString();
  const res = await fetch(url, { headers: { "User-Agent": UA, Accept: "application/json", Authorization: `Basic ${btoa("off:off")}` } });
  const text = await res.text();
  let body;
  try {
    body = JSON.parse(text);
  } catch {
    body = { _nonJson: text.slice(0, 500) };
  }
  const fixture = { capturedAt: new Date().toISOString(), request: { method: "GET", url, userAgent: "RAHASYA/0.1.0 (<redacted contact>)" }, status: res.status, body };
  writeFileSync(new URL(`${name}.json`, out), JSON.stringify(fixture, null, 2));
  console.log(`${name}: HTTP ${res.status}${body?.count !== undefined ? ` count=${body.count}` : ""}${body?.status !== undefined ? ` status=${JSON.stringify(body.status)}` : ""}`);
  await sleep(7000); // stay far below 10 searches / 15 reads per minute
  return body;
}

const SF = "code,product_name,brands,quantity,product_quantity,product_quantity_unit,serving_size,serving_quantity,nutrition_data_per,nutriments,categories_tags,countries_tags,last_modified_t";
const q = "categories_tags_en=biscuits&countries_tags_en=india&page_size=10&sort_by=popularity_key";

const plain = await get("off-v2-search-biscuits-india", `/api/v2/search?${q}&fields=${SF}`);
// Two syntaxes appear in the docs; capture both so tests use whichever OFF actually honours.
await get("off-v2-search-biscuits-india-sugars-lt-20-opsyntax", `/api/v2/search?${q}&sugars_100g%3C20&fields=${SF}`);
await get("off-v2-search-biscuits-india-sugars-lt-20-namesyntax", `/api/v2/search?${q}&sugars_100g_lt_20&fields=${SF}`);
await get("off-v2-search-biscuits-india-proteins-gt-8-opsyntax", `/api/v2/search?${q}&proteins_100g%3E8&fields=${SF}`);

const code = (plain?.products ?? []).find((p) => p?.nutriments && Object.keys(p.nutriments).length > 3)?.code;
const PF = `${SF},ingredients_text,allergens_tags,schema_version,nutrition,product_type`;
if (code) await get("off-v3.6-product-found", `/api/v3.6/product/${code}?fields=${PF}`);
else console.log("No product with nutriments in the search result; product fixture not captured.");
await get("off-v3.6-product-not-found", `/api/v3.6/product/0000000000000?fields=${PF}`);
