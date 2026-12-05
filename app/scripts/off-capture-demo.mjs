// Captures REAL OFF records + the category searches used by Compare for the team's demo packs (Boost, Dairy Milk),
// so every demo step has an offline replay. Run: node --env-file=.env.local scripts/off-capture-demo.mjs (contact redacted)
import { writeFileSync } from "node:fs";
const base = process.env.OFF_BASE_URL || "https://world.openfoodfacts.net";
if (!process.env.OFF_CONTACT_EMAIL) throw new Error("OFF_CONTACT_EMAIL not set");
const H = { "User-Agent": `RAHASYA/0.1.0 (${process.env.OFF_CONTACT_EMAIL})`, Authorization: `Basic ${btoa("off:off")}` };
const PF = "code,product_name,brands,quantity,product_quantity,product_quantity_unit,serving_size,nutrition,categories_tags,countries_tags,last_modified_t,ingredients_text,allergens_tags,schema_version,product_type";
const SF = "code,product_name,brands,quantity,product_quantity,product_quantity_unit,serving_size,nutrition_data_per,nutriments,categories_tags,countries_tags,last_modified_t,ingredients_text";
const jobs = [
  ["off-v3.6-product-boost", `/api/v3.6/product/8909106018327?fields=${PF}`],
  ["off-v3.6-product-dairymilk", `/api/v3.6/product/7622202818332?fields=${PF}`],
  ["off-v2-compare-beverage-preparations-india", `/api/v2/search?categories_tags=en%3Abeverage-preparations&countries_tags=en%3Aindia&page_size=50&page=1&sort_by=popularity_key&fields=${SF}`],
  ["off-v2-compare-chocolates-india", `/api/v2/search?categories_tags=en%3Achocolates&countries_tags=en%3Aindia&page_size=50&page=1&sort_by=popularity_key&fields=${SF}`],
];
for (const [name, path] of jobs) {
  const r = await fetch(base + path, { headers: H });
  const body = await r.json();
  writeFileSync(new URL(`../src/lib/__fixtures__/${name}.json`, import.meta.url), JSON.stringify({ capturedAt: new Date().toISOString(), request: { method: "GET", url: base + path, userAgent: "RAHASYA/0.1.0 (<redacted contact>)" }, status: r.status, body }));
  console.log(name, r.status, body.count ?? body.status);
  await new Promise((res) => setTimeout(res, 7000));
}
