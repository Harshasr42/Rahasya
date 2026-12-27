// In-memory Postgres (PGlite) dry run of 0009_product_resolver.sql on 0001→0008. NEVER touches Supabase.
// Run from a temp folder: npm i @electric-sql/pglite@0.3 && node pglite-0009.mjs <app>/supabase [prepared-import.jsonl]
// With a file from scripts/off-import-india.mjs it also measures how much space those rows take.
// PGlite is not Supabase: a staging run of P0009_check.sql is still required.
import { PGlite } from "@electric-sql/pglite";
import { pg_trgm } from "@electric-sql/pglite/contrib/pg_trgm";
import fs from "node:fs";
import path from "node:path";

const dir = process.argv[2];
const read = (f) => fs.readFileSync(path.join(dir, f), "utf8");
const SUPA = `
create role anon nologin; create role authenticated nologin; create role service_role nologin bypassrls;
create schema auth; create schema extensions;
create table auth.users (id uuid primary key, is_anonymous boolean default true, last_sign_in_at timestamptz, created_at timestamptz default now());
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
grant usage on schema public, auth, extensions to anon, authenticated, service_role;
grant execute on function auth.uid() to anon, authenticated, service_role;
alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
alter default privileges in schema public grant all on functions to anon, authenticated, service_role;
`;
const U1 = "11111111-1111-4111-8111-111111111111";
const U2 = "22222222-2222-4222-8222-222222222222";
const GTIN = "08901063011236";
const results = [];
const ok = (name, cond, detail = "") => results.push({ name, pass: !!cond, detail });
const db = new PGlite({ extensions: { pg_trgm } });
const as = async (role, user, sql, params) => {
  await db.exec(`set role ${role}; select set_config('request.jwt.claim.sub', '${user}', false);`);
  try {
    return { rows: (await db.query(sql, params)).rows, error: null };
  } catch (e) {
    return { rows: [], error: String(e.message ?? e) };
  } finally {
    await db.exec("reset role;");
  }
};
const apply = async (sql) => db.exec(sql).then(() => true, (e) => (console.error(String(e.message ?? e)), false));
const one = async (sql) => (await db.query(sql)).rows[0];

await db.exec(SUPA);
await db.exec(read("migrations/0001_init.sql").replace(/create extension if not exists pgcrypto;/i, ""));
for (const m of ["0002_p1_log_share_off.sql", "0003_discovery.sql", "0004_share_links.sql", "0005_saved_alternatives.sql", "0006_households_quota_protect.sql", "0007_shared_catalogue.sql", "0008_scan_pack_text.sql"]) await db.exec(read(`migrations/${m}`));
await db.exec(`insert into auth.users (id, created_at) values ('${U1}', now() - interval '30 days'), ('${U2}', now() - interval '30 days');`);

// Cached products as they really are: real brand and name spellings from Open Food Facts India, plus a search page.
const cached = [
  ["8901063139374", "Britannia", "BOURBON"], ["8901063139206", "Britania", "Bourbon"], ["8901063093287", "Britannia", "Good Day Cashew Cookies"], ["8901063136434", "Britannia", "Milk Bikis"],
  ["7622202334009", "Cadbury", "Dairy Milk"], ["7622201442019", "Cadbury", "Cadbury Dairy Milk"], ["8901725013592", "Sunfeast", "Bourbon Bliss"], ["8901058851298", "Nestlé", "Maggi 2-Minute Noodles"], ["89009802", "Nestlé", "Munch"],
];
const putProduct = (key, brand, name) => db.query("insert into public.external_product_cache (source, key, payload, api_version, retrieved_at) values ('open_food_facts', $1, $2, 'v3.6', now())", [key, JSON.stringify({ kind: "ok", data: { product: { brand, name } } })]);
for (const [k, b, n] of cached.slice(0, 5)) await putProduct(k, b, n); // before the migration…
await db.query("insert into public.external_product_cache (source, key, payload, api_version, retrieved_at) values ('open_food_facts', 'search:en:biscuits', '{\"products\":[]}', 'v2-search', now())");

const m9 = read("migrations/0009_product_resolver.sql");
ok("applies on 0001→0008", await apply(m9));
ok("re-runs cleanly", await apply(m9));
for (const [k, b, n] of cached.slice(5)) await putProduct(k, b, n); // …and after it

// name search
const find = (text, prefix = null, limit = 30) => as("service_role", "", "select key, same_company, score from public.find_cached_products($1, $2, $3)", [text, prefix, limit]);
const bourbon = await find("Britannia Bourbon", "8901063");
ok("finds both Britannia Bourbon packs first, although one spells the brand 'Britania'", bourbon.rows.slice(0, 2).map((r) => r.key).sort().join() === "8901063139206,8901063139374", bourbon.error ?? JSON.stringify(bourbon.rows));
ok("rows cached before the migration are searchable too", bourbon.rows.some((r) => r.key === "8901063139374"));
ok("says which results share the company number", bourbon.rows.every((r) => r.same_company === r.key.startsWith("8901063")));
const dairy = await find("Cadbury Dairy Milk", "8901233");
ok("finds the product under other company numbers", dairy.rows.slice(0, 2).map((r) => r.key).sort().join() === "7622201442019,7622202334009" && dairy.rows.every((r) => !r.same_company), JSON.stringify(dairy.rows));
ok("an unknown name finds nothing", (await find("Zyxw Qvutsr")).rows.length === 0);
ok("a search page is never returned as a product", (await find("biscuits")).rows.every((r) => /^\d+$/.test(r.key)));
ok("limit is bounded; odd input is harmless", (await find("Britannia", "x' or 1=1", 100000)).error === null && (await find("%_\\'\"")).error === null && (await find(null)).rows.length === 0);
ok("signed-in and anon cannot search the cache", !!(await as("authenticated", U1, "select * from public.find_cached_products('Britannia')")).error && !!(await as("anon", "", "select * from public.find_cached_products('Britannia')")).error);
ok("search_text cannot be written by hand", !!(await as("service_role", "", "update public.external_product_cache set search_text = 'x'")).error);

// label text on contributions
const c1 = (await as("authenticated", U1, "select public.my_contributor() id")).rows[0]?.id;
const c2 = (await as("authenticated", U2, "select public.my_contributor() id")).rows[0]?.id;
const nutrients = JSON.stringify([{ nutrientId: "total_sugars", value: "25", unit: "g", basis: "per_100g" }]);
const share = (user, cid, text) => as("authenticated", user, "insert into public.contributions (contributor_id, barcode, pack_qty, pack_unit, market, preparation, name, nutrients, method, ingredients_text, allergen_statement) values ($1, $2, 100, 'g', 'INDIA', 'as_sold', 'Marie Gold', $3, 'label_photo', $4, 'Contains wheat') returning id", [cid, GTIN, nutrients, text]);
const LIST = "Refined wheat flour (62%), sugar, emulsifiers (322, 471, 476), colour (102, 110, 122, 124, 133)";
const a = await share(U1, c1, LIST);
const b = await share(U2, c2, LIST);
ok("label text is stored with an entry", !a.error && !b.error, a.error ?? b.error);
for (const bad of ["sugar, me@example.org", "https://x.example/a.jpg", "data:image/png;base64,AAAA", "call 98765 43210", "10012345678901", "", "x".repeat(2001)]) ok(`refused by the database: ${bad.slice(0, 24) || "(empty)"}`, !!(await share(U1, c1, bad)).error);
ok("anon reads the text but still not contributor_id", (await as("anon", "", "select ingredients_text, allergen_statement from public.contributions")).rows.length === 2 && !!(await as("anon", "", "select contributor_id from public.contributions")).error);
ok("a user cannot change shared text", !!(await as("authenticated", U1, "update public.contributions set ingredients_text = 'x'")).error);
const pool = await as("service_role", "", `select * from public.consensus_pool('${GTIN}', 100, 'g', '', 'INDIA', 'as_sold')`);
ok("consensus_pool returns the text and the account age", pool.rows.length === 2 && pool.rows.every((r) => r.ingredients_text === LIST && r.allergen_statement === "Contains wheat" && r.account_created_at), pool.error);
ok("signed-in cannot call consensus_pool or publish_consensus", !!(await as("authenticated", U1, `select * from public.consensus_pool('${GTIN}', 100, 'g', '', 'INDIA', 'as_sold')`)).error && !!(await as("authenticated", U1, "select public.publish_consensus('{}')")).error);
const publish = (text, entries = [a, b]) => as("service_role", "", "select public.publish_consensus($1) id", [JSON.stringify({
  key: { barcode: GTIN, pack_qty: "100", pack_unit: "g", variant_key: "", market: "INDIA", preparation: "as_sold" },
  status_updates: entries.map((x) => ({ id: x.rows[0]?.id, status: "agreed" })),
  version: { basis: "community_agreement", name: "Marie Gold", brand: "Britannia", variant: null, category_tags: [], nutrients: JSON.parse(nutrients), value_sources: { total_sugars: { basis: "community_agreement", agreeing: 2 } }, evidence: entries.map((x) => ({ nutrient_id: "total_sugars", contribution_id: x.rows[0]?.id })), ...text },
})]);
ok("publishes the agreed text word for word", !(await publish({ ingredients_text: LIST, allergen_statement: "Contains wheat", may_contain_statement: null })).error && (await one("select ingredients_text t, may_contain_statement m from public.catalogue_versions where version = 1")).t === LIST);
ok("publishing without the text keys (older app) still works", !(await publish({})).error && (await one("select ingredients_text t from public.catalogue_versions where version = 2")).t === null);
ok("versions stay immutable", /immutable/.test((await as("service_role", "", "update public.catalogue_versions set ingredients_text = 'x'")).error ?? ""));
ok("a user's export includes the text", (await as("authenticated", U1, "select ingredients_text from public.my_contributions()")).rows[0]?.ingredients_text === LIST);
ok("a user's delete removes their entry and its text", (await as("authenticated", U1, "select public.delete_my_contributions() n")).rows[0]?.n === 1 && (await one("select count(*)::int n from public.contributions")).n === 1);

// web checks
ok("the server records a web check, and only a date and yes/no", !(await as("service_role", "", `insert into public.resolver_web_checks (barcode, found) values ('${GTIN}', false)`)).error && (await db.query("select column_name c from information_schema.columns where table_name = 'resolver_web_checks' order by 1")).rows.map((r) => r.c).join() === "barcode,checked_at,found");
ok("signed-in and anon cannot read web checks", !!(await as("authenticated", U1, "select * from public.resolver_web_checks")).error && !!(await as("anon", "", "select * from public.resolver_web_checks")).error);

const chk = await db.query(read("checks/P0009_check.sql").replace(/^begin transaction read only;|^rollback;/gim, "").replace(/;\s*$/, ""));
const bad = chk.rows.filter((r) => r.ok !== true);
ok(`P0009_check.sql: all ${chk.rows.length} rows ok`, chk.rows.length >= 20 && bad.length === 0, JSON.stringify(bad));

// rollback, alone and together with 0007's
const before = (await one("select count(*)::int n from public.external_product_cache")).n;
ok("rollback applies", await apply(read("rollback/0009_rollback.sql")));
ok("rollback keeps cached products, entries and versions", (await one("select count(*)::int n from public.external_product_cache")).n === before && (await one("select count(*)::int n from public.contributions")).n === 1 && (await one("select count(*)::int n from public.catalogue_versions")).n === 2);
ok("after rollback the 0007 functions work again", (await as("service_role", "", `select * from public.consensus_pool('${GTIN}', 100, 'g', '', 'INDIA', 'as_sold')`)).rows.length === 1 && !(await publish({}, [b])).error); // a was deleted above
ok("re-applies after rollback", await apply(m9));
ok("0009 then 0007 roll back in order, and both re-apply", (await apply(read("rollback/0009_rollback.sql"))) && (await apply(read("rollback/0007_rollback.sql"))) && (await apply(read("migrations/0007_shared_catalogue.sql"))) && (await apply(m9)));

const failed = results.filter((r) => !r.pass);
for (const r of results) console.log(`${r.pass ? "PASS" : "FAIL"}  ${r.name}${!r.pass && r.detail ? "  — " + r.detail : ""}`);
console.log(`\n${results.length - failed.length}/${results.length} passed`);

// How much space prepared import rows take (each copied under new barcodes until there are enough to measure).
if (process.argv[3]) {
  const rows = fs.readFileSync(process.argv[3], "utf8").split("\n").filter(Boolean).flatMap((l) => { try { return [JSON.parse(l)]; } catch { return []; } });
  const COPIES = Math.ceil(3000 / rows.length);
  await db.exec("truncate public.external_product_cache");
  for (let c = 0; c < COPIES; c++)
    for (let i = 0; i < rows.length; i += 100)
      await db.query("insert into public.external_product_cache (source, key, payload, api_version, retrieved_at) select 'open_food_facts', x ->> 'k', x -> 'p', 'v3.6', now() from jsonb_array_elements($1::jsonb) x", [JSON.stringify(rows.slice(i, i + 100).map((r, j) => ({ k: String(8900000000000 + c * 100000 + i + j), p: r.payload })))]);
  await db.exec("vacuum analyze public.external_product_cache");
  const s = await one("select count(*)::int n, pg_total_relation_size('public.external_product_cache')::float8 total, pg_relation_size('public.external_product_cache_search_idx')::float8 idx from public.external_product_cache");
  const t0 = performance.now();
  await find("Britannia Bourbon", "8901063");
  console.log(`\n${rows.length} prepared rows, copied to ${s.n}: ${Math.round(s.total / s.n)} bytes a row in Postgres (name index ${Math.round(s.idx / s.n)}). 27,095 rows ≈ ${Math.round((s.total / s.n) * 27095 / 1e6)} MB. One search: ${Math.round(performance.now() - t0)} ms.`);
}
process.exit(failed.length ? 1 : 0);
