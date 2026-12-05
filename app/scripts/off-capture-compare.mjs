// Captures the two REAL v2 searches the compare endpoint makes for Britannia Bourbon (8901063139374), as fixtures.
// Run: node --env-file=.env.local scripts/off-capture-compare.mjs   (2 GETs to staging, 7 s apart; contact redacted)
import { writeFileSync } from "node:fs";
const base = process.env.OFF_BASE_URL || "https://world.openfoodfacts.net";
if (!process.env.OFF_CONTACT_EMAIL) throw new Error("OFF_CONTACT_EMAIL not set");
const H = { "User-Agent": `RAHASYA/0.1.0 (${process.env.OFF_CONTACT_EMAIL})`, Authorization: `Basic ${btoa("off:off")}` };
const FIELDS = "code,product_name,brands,quantity,product_quantity,product_quantity_unit,serving_size,nutrition_data_per,nutriments,categories_tags,countries_tags,last_modified_t,ingredients_text";
for (const tag of ["en:chocolate-biscuits", "en:biscuits"]) {
  const path = `/api/v2/search?categories_tags=${encodeURIComponent(tag)}&countries_tags=${encodeURIComponent("en:india")}&page_size=50&page=1&sort_by=popularity_key&fields=${FIELDS}`;
  const r = await fetch(base + path, { headers: H });
  const body = await r.json();
  const name = `off-v2-compare-${tag.replace("en:", "")}-india`;
  writeFileSync(new URL(`../src/lib/__fixtures__/${name}.json`, import.meta.url), JSON.stringify({ capturedAt: new Date().toISOString(), request: { method: "GET", url: base + path, userAgent: "RAHASYA/0.1.0 (<redacted contact>)" }, status: r.status, body }, null, 1));
  console.log(name, r.status, "count", body.count, "returned", body.products?.length);
  await new Promise((res) => setTimeout(res, 7000));
}
