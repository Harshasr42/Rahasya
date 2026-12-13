// In-memory Postgres (PGlite) dry run of 0008_scan_pack_text.sql on 0001→0007. NEVER touches Supabase.
// Run from a temp folder: npm i @electric-sql/pglite@0.3 && node pglite-0008.mjs <app>/supabase
import { PGlite } from "@electric-sql/pglite";
import fs from "node:fs";
import path from "node:path";

const dir = process.argv[2];
const read = (f) => fs.readFileSync(path.join(dir, f), "utf8");
const SUPA = `
create role anon nologin; create role authenticated nologin; create role service_role nologin bypassrls;
create schema auth;
create table auth.users (id uuid primary key, is_anonymous boolean default true, last_sign_in_at timestamptz, created_at timestamptz default now());
create function auth.uid() returns uuid language sql stable as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
grant usage on schema public, auth to anon, authenticated, service_role;
grant execute on function auth.uid() to anon, authenticated, service_role;
alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
alter default privileges in schema public grant all on functions to anon, authenticated, service_role;
`;
const U1 = "11111111-1111-4111-8111-111111111111";
const U2 = "22222222-2222-4222-8222-222222222222";
const results = [];
const ok = (name, cond, detail = "") => results.push({ name, pass: !!cond, detail });
const db = new PGlite();
const as = async (role, user, sql) => {
  await db.exec(`set role ${role}; select set_config('request.jwt.claim.sub', '${user}', false);`);
  try {
    return { rows: (await db.query(sql)).rows, error: null };
  } catch (e) {
    return { rows: [], error: String(e.message ?? e) };
  } finally {
    await db.exec("reset role;");
  }
};
const apply = async (sql) => db.exec(sql).then(() => true, (e) => (console.error(String(e.message ?? e)), false));
const fails = async (sql) => db.exec(sql).then(() => false, () => true);

await db.exec(SUPA);
await db.exec(read("migrations/0001_init.sql").replace(/create extension if not exists pgcrypto;/i, ""));
for (const m of ["0002_p1_log_share_off.sql", "0003_discovery.sql", "0004_share_links.sql", "0005_saved_alternatives.sql", "0006_households_quota_protect.sql", "0007_shared_catalogue.sql"]) await db.exec(read(`migrations/${m}`));
await db.exec(`insert into auth.users (id) values ('${U1}'), ('${U2}');`);
await db.exec(`insert into public.households (owner_id) values ('${U1}'), ('${U2}');`);
const h1 = (await db.query(`select id from public.households where owner_id = '${U1}'`)).rows[0].id;
await db.exec(`insert into public.scans (household_id, product_name) values ('${h1}', 'Old scan');`);

const m8 = read("migrations/0008_scan_pack_text.sql");
ok("applies on 0001→0007", await apply(m8));
ok("re-runs cleanly", await apply(m8));
ok("an older scan keeps NULL packet text", (await db.query("select ingredients_text, claims from public.scans where product_name = 'Old scan'")).rows[0]?.ingredients_text === null);
ok("a full packet row is accepted", await apply(`insert into public.scans (household_id, product_name, ingredients_text, allergen_statement, veg_mark, claims, pack_unreadable)
  values ('${h1}', 'P2 scan', 'Oats, sugar', 'Contains gluten', 'green', array['Low fat'], array['best_before'])`));
ok("an unknown veg mark is refused", await fails(`insert into public.scans (household_id, veg_mark) values ('${h1}', 'red')`));
ok("an unknown unreadable field is refused", await fails(`insert into public.scans (household_id, pack_unreadable) values ('${h1}', array['price'])`));
ok("more than 20 claims are refused", await fails(`insert into public.scans (household_id, claims) values ('${h1}', array_fill('x'::text, array[21]))`));
ok("another household cannot read the packet text (existing RLS)", (await as("authenticated", U2, "select ingredients_text from public.scans")).rows.length === 0);
ok("the owner household reads it", (await as("authenticated", U1, "select ingredients_text from public.scans where ingredients_text is not null")).rows.length === 1);
ok("rollback applies", await apply(read("rollback/0008_rollback.sql")));
ok("re-applies after rollback", await apply(m8));

for (const r of results) console.log(`${r.pass ? "PASS" : "FAIL"}  ${r.name}${!r.pass && r.detail ? "  — " + r.detail : ""}`);
process.exit(results.every((r) => r.pass) ? 0 : 1);
