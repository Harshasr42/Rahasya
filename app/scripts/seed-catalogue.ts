// Seed the real catalogue from two independent transcription sheets (doc 04 §2, T-28).
// Usage (server-side only; the service-role key never leaves this machine):
//   node --env-file=.env.local scripts/seed-catalogue.ts catalogue/sheet-a.csv catalogue/sheet-b.csv ["reconciliation notes"]
import { readFileSync } from "node:fs";
import { createClient } from "@supabase/supabase-js";
import { buildCatalogue, diffSheets, parseSheet } from "../src/catalogue/sheets.ts";

const [fileA, fileB, notes] = process.argv.slice(2);
if (!fileA || !fileB) {
  console.error("Usage: node --env-file=.env.local scripts/seed-catalogue.ts <sheet-a.csv> <sheet-b.csv> [notes]");
  process.exit(1);
}
const a = parseSheet(readFileSync(fileA, "utf8"));
const b = parseSheet(readFileSync(fileB, "utf8"));
const mismatches = diffSheets(a, b);
if (mismatches.length) {
  console.error("Sheets disagree. Re-read each physical pack, fix the sheets, and log the resolution:");
  for (const m of mismatches) console.error(`  ${m.key}  ${m.column}: A="${m.a}"  B="${m.b}"`);
  process.exit(2);
}
const products = buildCatalogue(a, b, notes ?? null);

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!url || !key) {
  console.error("NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are required.");
  process.exit(1);
}
const db = createClient(url, key, { auth: { persistSession: false } });

for (const p of products) {
  const { nutrients, ...withKey } = p;
  const product: Partial<typeof withKey> = { ...withKey };
  delete product.key; // the sheet join key is not a DB column
  const up = await db.from("catalogue_products").upsert(product, { onConflict: "brand,name,variant" }).select("id").single();
  if (up.error || !up.data) {
    console.error(`Failed to upsert ${p.name}: ${up.error?.message}`);
    process.exit(3);
  }
  const id = up.data.id as string;
  const del = await db.from("catalogue_nutrients").delete().eq("product_id", id);
  if (del.error) {
    console.error(`Failed to clear nutrients for ${p.name}: ${del.error.message}`);
    process.exit(3);
  }
  const ins = await db.from("catalogue_nutrients").insert(nutrients.map((n) => ({ ...n, product_id: id })));
  if (ins.error) {
    console.error(`Failed to insert nutrients for ${p.name}: ${ins.error.message}`);
    process.exit(3);
  }
  console.log(`Seeded ${p.brand} ${p.name} (${p.variant}): ${nutrients.length} nutrient rows`);
}
console.log(`Done: ${products.length} products, status "Independently double-transcribed from package — not laboratory tested".`);
