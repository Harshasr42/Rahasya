// Open Food Facts India → external_product_cache, in two separate steps. OFF data is ODbL (https://world.openfoodfacts.org/data).
//   1. Prepare (default; no key, no database): download, map with the live lookup's own rules, write a local .jsonl.
//        node scripts/off-import-india.mjs [--limit 100] [--compare 10] [--out FILE]   sample: daily change files, ≤ 100 MB
//        node scripts/off-import-india.mjs --full [--compare 10] [--out FILE]          everything: 14 GB, streamed, not saved
//   2. Write a prepared file to the database (owner OK only). Safe to repeat; never replaces a newer record.
//        node --env-file=.env.local scripts/off-import-india.mjs --write FILE
// The full export keeps each product in the schema it was last saved in; older schemas are rejected and stay live lookups.
import { register } from "node:module";
import { createWriteStream, mkdirSync, readFileSync, renameSync } from "node:fs";
import { finished } from "node:stream/promises";
import { tmpdir } from "node:os";
import { dirname, isAbsolute, join, relative, resolve } from "node:path";
import { parseArgs } from "node:util";

register("./ts-hooks.mjs", import.meta.url);
const { deltaFile, importRow } = await import("../src/lib/off/importRow.ts");
const { gunzipLines, resumableBytes } = await import("../src/lib/off/importStream.ts");
const { PRODUCT_FIELDS, readOffBody } = await import("../src/lib/off/lookup.ts");
const { OFF_API_VERSION } = await import("../src/lib/off/mapper.ts");

const DELTA = "https://static.openfoodfacts.org/data/delta/";
const FULL = "https://static.openfoodfacts.org/data/openfoodfacts-products.jsonl.gz";
const API = "https://world.openfoodfacts.org";
const MAX_SAMPLE_BYTES = 100_000_000;
const HEADERS = { "User-Agent": "off-import-check/1.0", Accept: "application/json" };
const mb = (n) => `${(n / 1e6).toFixed(1)} MB`;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const die = (msg) => {
  console.error(`off-import-india: ${msg}`);
  process.exit(1);
};

const { values: args } = parseArgs({ options: { limit: { type: "string" }, compare: { type: "string", default: "0" }, out: { type: "string" }, full: { type: "boolean", default: false }, write: { type: "string" } } });

// ---------- step 2: write ----------
async function write(file) {
  if (args.full || args.out || args.limit) die("--write takes only a prepared file.");
  if (!file.endsWith(".jsonl")) die("--write needs a finished .jsonl file (a .partial file is an unfinished download).");
  const rows = readFileSync(file, "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l));
  const bad = rows.findIndex((r) => r.source !== "open_food_facts" || !/^\d{8,14}$/.test(r.key) || r.payload?.licence !== "ODbL-1.0" || !["ok", "incomplete"].includes(r.payload.kind) || !(Date.parse(r.retrieved_at) <= Date.now()));
  if (!rows.length || bad >= 0) die(rows.length ? `line ${bad + 1} is not an import row; nothing written.` : "the file is empty.");
  const { NEXT_PUBLIC_SUPABASE_URL: url, SUPABASE_SERVICE_ROLE_KEY: key } = process.env;
  if (!url || !key) die("NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are required.");
  const { createClient } = await import("@supabase/supabase-js");
  const { writeRows } = await import("../src/lib/off/importWrite.ts");
  console.log(`Writing ${rows.length} rows to ${new URL(url).host}`);
  try {
    console.table(await writeRows(createClient(url, key, { auth: { persistSession: false } }), rows, (n) => console.log(`  ${n} of ${rows.length}`)));
  } catch (e) {
    die(`${e instanceof Error ? e.message : e}. Stopped; rows already written are fine, and it is safe to run again.`);
  }
}

// ---------- step 1: prepare ----------
async function get(url, init = {}) {
  const res = await fetch(url, { headers: HEADERS, signal: AbortSignal.timeout(30_000), ...init });
  if (!res.ok) throw new Error(`HTTP ${res.status} for ${url}`);
  return res;
}
const head = async (url) => {
  const h = (await get(url, { method: "HEAD" })).headers;
  return { size: Number(h.get("content-length")), modified: h.get("last-modified") };
};

async function sources() {
  if (args.full) {
    const { size, modified } = await head(FULL);
    // The file is finished some hours after its data was read. A day earlier is certainly not newer than the data.
    const date = new Date(Date.parse(modified) - 86_400_000).toISOString();
    return [{ url: FULL, size, date }];
  }
  const names = (await (await get(`${DELTA}index.txt`)).text()).split(/\r?\n/).map(deltaFile).filter(Boolean);
  names.sort((a, b) => b.date.localeCompare(a.date));
  const files = [];
  let planned = 0;
  // One size request at a time: the host answers a burst with HTTP 429.
  for (const f of names) {
    const { size } = await head(DELTA + f.name);
    if (!(size > 0) || planned + size > MAX_SAMPLE_BYTES) break;
    files.push({ url: DELTA + f.name, size, date: f.date });
    planned += size;
    await sleep(500);
  }
  return files;
}

async function prepare() {
  const limit = Number(args.limit ?? (args.full ? Infinity : 100));
  const compare = Number(args.compare);
  if (!(limit >= 1) || (limit !== Infinity && !Number.isInteger(limit))) die("--limit must be a whole number of 1 or more.");
  if (!Number.isInteger(compare) || compare < 0 || compare > 11) die("--compare must be 0 to 11 (the live API allows 12 a minute).");
  const out = resolve(args.out ?? join(tmpdir(), "rahasya-off-import", `${args.full ? "full" : "sample"}-${new Date().toISOString().replace(/[:.]/g, "-")}.jsonl`));
  const fromRepo = relative(resolve(import.meta.dirname, "../.."), out);
  if (!fromRepo.startsWith("..") && !isAbsolute(fromRepo)) die("--out must be outside the repo.");
  if (!out.endsWith(".jsonl")) die("--out must end in .jsonl.");

  const files = await sources();
  console.log(`${files.length} file(s), up to ${mb(files.reduce((s, f) => s + f.size, 0))}. Data of ${files[0]?.date}. Licence: ODbL-1.0.`);
  mkdirSync(dirname(out), { recursive: true });
  const file = createWriteStream(`${out}.partial`, { flags: "wx" });
  const fileDone = finished(file);
  fileDone.catch((e) => die(`cannot write ${out}: ${e.message}`));

  const seen = new Set(); // newest file first, so the first copy of a product is the newest
  const tally = {};
  const has = { name: 0, "pack size": 0, nutrition: 0, ingredients: 0, "allergen tags": 0, "trace tags": 0 };
  const sample = []; // rows kept in memory for the live comparison
  const changedTags = [];
  let kept = 0;
  let bytesOut = 0;
  let rowsRead = 0;
  let badJson = 0;
  let bytesIn = 0;
  const t0 = Date.now();
  let lastNote = t0;
  const count = async function* (bytes) {
    for await (const b of bytes) {
      bytesIn += b.length;
      yield b;
    }
  };
  for (const f of files) {
    if (seen.size >= limit) break;
    for await (const line of gunzipLines(count(resumableBytes(f.url, { headers: HEADERS })))) {
      rowsRead++;
      if (Date.now() - lastNote > 60_000) {
        lastNote = Date.now();
        console.log(`  ${mb(bytesIn)} of ${mb(f.size)}, ${rowsRead} rows, ${seen.size} India, ${kept} kept, ${Math.round((lastNote - t0) / 60_000)} min`);
      }
      if (!line.includes('"en:india"')) continue;
      let raw;
      try {
        raw = JSON.parse(line);
      } catch {
        badJson++;
        continue;
      }
      const r = importRow(raw, f.date);
      if (r.kind === "skipped") continue;
      const id = typeof raw?.code === "string" ? raw.code : `row ${rowsRead}`;
      if (seen.has(id)) continue;
      seen.add(id);
      const label = r.kind === "rejected" ? `rejected: ${r.reason}` : r.row.payload.kind === "ok" ? "accepted" : `incomplete: ${r.row.payload.reason}`;
      tally[label] = (tally[label] ?? 0) + 1;
      if (r.kind === "row") {
        const d = r.row.payload.data;
        kept++;
        has.name += !!d.product.name;
        has["pack size"] += !!d.product.netQty;
        has.nutrition += hasValues(d);
        has.ingredients += !!d.ingredients;
        has["allergen tags"] += !!d.allergenTags.length;
        has["trace tags"] += !!d.tracesTags.length;
        if (!same(d.allergenTags, raw.allergens_tags ?? []) || !same(d.tracesTags, raw.traces_tags ?? [])) changedTags.push(r.row.key);
        if (sample.length < 500) sample.push(r.row);
        const text = `${JSON.stringify(r.row)}\n`;
        bytesOut += Buffer.byteLength(text);
        file.write(text);
      }
      if (seen.size >= limit) break;
    }
  }
  file.end();
  await fileDone;

  console.log(`Read ${rowsRead} rows from ${mb(bytesIn)} in ${Math.round((Date.now() - t0) / 1000)} s. India products: ${seen.size}. Damaged lines: ${badJson}.`);
  if (limit !== Infinity && seen.size < limit) console.log(`NOTE: only ${seen.size} of ${limit} found.`);
  console.table(tally);
  console.log(`Of the ${kept} kept rows, how many have:`);
  console.table(has);
  console.log(`Allergen or trace tags changed by the import: ${changedTags.length} of ${kept}`, changedTags.slice(0, 20).join(" "));
  const ok = (await compareLive(sample, compare)) && !changedTags.length && kept > 0;
  if (ok) renameSync(`${out}.partial`, out);
  console.log(`${mb(bytesOut)} of JSON, ${Math.round(bytesOut / Math.max(1, kept))} bytes a row.`);
  console.log(ok ? `Prepared file: ${out}` : `NOT READY: a check failed, so the file stays ${out}.partial and --write refuses it.`);
  if (!ok) process.exitCode = 1;
}

// ---------- live comparison ----------
function hasValues(d) {
  return d.nutrients.some((n) => n.declaredValue !== null);
}
function same(a, b) {
  return JSON.stringify(a) === JSON.stringify(b);
}
/** True when every compared product is the same as in the live API, or was edited there after the export. */
async function compareLive(rows, n) {
  const view = ({ data: d }) =>
    d && {
      name: d.product.name, brand: d.product.brand, packText: d.product.variant, netQty: d.product.netQty, netUnit: d.product.netUnit,
      servingQty: d.product.servingQty, servingUnit: d.product.servingUnit, ingredients: d.ingredients, allergenTags: d.allergenTags, tracesTags: d.tracesTags,
      nutrients: d.nutrients.map((x) => `${x.nutrientId} ${x.declaredValue} ${x.declaredUnit} ${x.basis}`),
    };
  const basis = (r) => r.payload.data.nutrients[0]?.basis ?? "none";
  const score = ({ payload: { data: d } }) => (d.tracesTags.length ? 4 : 0) + (d.allergenTags.length ? 2 : 0) + (hasValues(d) ? 1 : 0);
  const ranked = [...rows].sort((a, b) => score(b) - score(a));
  const firsts = [...new Set(ranked.map(basis))].map((b) => ranked.find((r) => basis(r) === b));
  const picks = [...new Set([...firsts, ...ranked])].slice(0, n);
  let mismatches = 0;
  let failed = 0;
  for (const r of picks) {
    try {
      const body = await (await get(`${API}/api/${OFF_API_VERSION}/product/${r.key}?fields=${PRODUCT_FIELDS}`)).json();
      const live = readOffBody(body, r.key, r.retrieved_at);
      const a = { kind: r.payload.kind, ...view(r.payload) };
      const b = { kind: live.kind, ...view(live) };
      const diff = Object.keys(a).filter((f) => !same(a[f], b[f]));
      const edited = Date.parse(live.data?.product.sourceLastModified ?? "") > Date.parse(r.source_last_modified ?? "");
      if (diff.length && !edited) mismatches++;
      console.log(`live ${r.key} (${basis(r)}): ${diff.length ? `${edited ? "EDITED SINCE THE EXPORT" : "MISMATCH"} in ${diff.join(", ")}` : "same"}`);
      for (const f of diff) console.log(`   ${f}\n     export ${JSON.stringify(a[f])}\n     live   ${JSON.stringify(b[f])}`);
    } catch (e) {
      failed++;
      console.log(`live ${r.key}: NOT COMPARED (${e instanceof Error ? e.message : e})`);
    }
    await sleep(1000);
  }
  if (picks.length) console.log(`Live comparison: ${picks.length - failed} compared, ${mismatches} mismatched, ${failed} failed.`);
  return !mismatches && !failed;
}

await (args.write !== undefined ? write(args.write) : prepare());
