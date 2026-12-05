// Throwaway in-memory Postgres (PGlite, Postgres 17) dry run of RAHASYA migrations 0001→0002→0003, re-runs, P1/P2,
// RLS behaviour, privileges, guarded aborts and rollback. NEVER touches Supabase. Not a project dependency — run from a
// temp folder:  mkdir t && cd t && npm i @electric-sql/pglite@0.3 && cp <app>/supabase/checks/pglite-dryrun.mjs . &&
//   node pglite-dryrun.mjs <app>/supabase/migrations <app>/supabase/rollback/0002_0003_rollback.sql <app>/supabase/checks
import { PGlite } from "@electric-sql/pglite";
import fs from "node:fs";
import path from "node:path";

const [mig, rollbackFile, checksDir] = process.argv.slice(2);
const read = (f) => fs.readFileSync(f, "utf8");
const m0001 = read(path.join(mig, "0001_init.sql")).replace(/create extension if not exists pgcrypto;/i, "");
const m0002 = read(path.join(mig, "0002_p1_log_share_off.sql"));
const m0003 = read(path.join(mig, "0003_discovery.sql"));
const rollback = read(rollbackFile);
const p2 = read(path.join(checksDir, "P2_postcheck.sql"));
const p1 = read(path.join(checksDir, "P1_precheck.sql"));

const results = [];
const ok = (name, cond, detail = "") => results.push({ name, pass: !!cond, detail });

// Supabase-like environment: roles, auth schema, default privileges granted to API roles.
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
const U1 = "11111111-1111-4111-8111-111111111111", U2 = "22222222-2222-4222-8222-222222222222";
const SEED = `
insert into auth.users (id) values ('${U1}'), ('${U2}');
insert into public.households (id, owner_id) values ('aaaaaaaa-0000-4000-8000-000000000001', '${U1}'), ('aaaaaaaa-0000-4000-8000-000000000002', '${U2}');
insert into public.profiles (id, household_id, display_name, is_owner) values
  ('bbbbbbbb-0000-4000-8000-000000000001', 'aaaaaaaa-0000-4000-8000-000000000001', 'Owner A', true),
  ('bbbbbbbb-0000-4000-8000-000000000002', 'aaaaaaaa-0000-4000-8000-000000000001', 'Member A', false),
  ('bbbbbbbb-0000-4000-8000-000000000003', 'aaaaaaaa-0000-4000-8000-000000000002', 'Owner B', true);
insert into public.scans (id, household_id, product_name, serving_qty, serving_unit, prompt_version)
select ('cccccccc-0000-4000-8000-00000000000' || g)::uuid, 'aaaaaaaa-0000-4000-8000-000000000001', 'Scan ' || g, 30, 'g', 'P1' from generate_series(1,3) g;
insert into public.scan_nutrients (scan_id, nutrient_id, printed_name, declared_value, declared_unit, basis, source, extraction_state, evidence_status)
select ('cccccccc-0000-4000-8000-00000000000' || s)::uuid, 'n' || n, 'N' || n, 1.5, 'g', 'per_100g', 'package_photo', 'user_confirmed', 'user_confirmed_against_package'
from generate_series(1,3) s, generate_series(1,9) n;
`;

async function fresh() {
  const db = new PGlite();
  await db.exec(SUPA);
  await db.exec(m0001);
  await db.exec(SEED);
  return db;
}
const one = async (db, q) => (await db.query(q)).rows[0];
const counts = (db) => one(db, "select (select count(*)::int from public.scans) s, (select count(*)::int from public.scan_nutrients) n");
const cols = async (db) => (await db.query("select column_name from information_schema.columns where table_schema='public' and table_name='scans' order by 1")).rows.map((r) => r.column_name);
const allowlist = async (db, tbl, col) =>
  (await db.query(`select c.conname, pg_get_constraintdef(c.oid) def from pg_constraint c where c.contype='c' and c.conrelid='${tbl}'::regclass and exists (select 1 from pg_attribute a where a.attrelid=c.conrelid and a.attnum=any(c.conkey) and a.attname='${col}')`)).rows;
const nVals = (def) => (def.match(/'[^']*'::text/g) ?? []).length;
const tryExec = async (db, sql) => {
  try {
    await db.exec(sql);
    return null;
  } catch (e) {
    return e.message;
  }
};
const asUser = async (db, uid, sql) => {
  await db.exec(`set role authenticated; select set_config('request.jwt.claim.sub', '${uid}', false);`);
  try {
    return { rows: (await db.query(sql)).rows };
  } catch (e) {
    return { error: e.message };
  } finally {
    await db.exec("reset role;");
  }
};

// ---- T1 baseline + P1 runs read-only
{
  const db = await fresh();
  ok("T1 0001 + seed: 3 scans, 27 nutrients", JSON.stringify(await counts(db)) === '{"s":3,"n":27}');
  const before = await cols(db);
  await db.exec(p1);
  ok("T1b P1 is read-only (schema unchanged)", JSON.stringify(await cols(db)) === JSON.stringify(before));

  // ---- T2/T3 migrations
  ok("T2 0002 applies", (await tryExec(db, m0002)) === null);
  ok("T3 0003 applies", (await tryExec(db, m0003)) === null);
  ok("T3b data preserved 3/27", JSON.stringify(await counts(db)) === '{"s":3,"n":27}');
  ok("T3c back-filled data_source", (await one(db, "select count(*)::int c from public.scans where data_source='package_photo'")).c === 3);
  const src = await allowlist(db, "public.scan_nutrients", "source");
  const st = await allowlist(db, "public.scan_nutrients", "extraction_state");
  const ds = await allowlist(db, "public.scans", "data_source");
  ok("T3d exactly one source allowlist, 6 values", src.length === 1 && nVals(src[0].def) === 6, src.map((r) => r.def).join(" | "));
  ok("T3e exactly one extraction_state allowlist, 7 values", st.length === 1 && nVals(st[0].def) === 7);
  ok("T3f exactly one data_source allowlist, 4 values", ds.length === 1 && nVals(ds[0].def) === 4);
  ok("T3g new values accepted (open_food_facts / external_record / catalogue)",
    (await tryExec(db, "begin; insert into public.scan_nutrients (scan_id,nutrient_id,printed_name,declared_value,declared_unit,basis,source,extraction_state) values ('cccccccc-0000-4000-8000-000000000001','x','X',1,'g','per_100g','open_food_facts','external_record'); update public.scans set data_source='catalogue' where product_name='Scan 1'; rollback;")) === null);
  ok("T3h unknown value still rejected", (await tryExec(db, "begin; update public.scan_nutrients set source='made_up' where nutrient_id='n1'; rollback;")) !== null);
  ok("T3i barcode CHECK enforced", (await tryExec(db, "begin; update public.scans set barcode='12ab' where product_name='Scan 1'; rollback;")) !== null);
  await db.exec("rollback;").catch(() => {});

  // ---- T4 re-runs (idempotent; 0002 after 0003 must NOT narrow)
  ok("T4 re-run 0002 after 0003 succeeds", (await tryExec(db, m0002)) === null);
  ok("T4b 0002 re-run did not narrow source (still 6)", nVals((await allowlist(db, "public.scan_nutrients", "source"))[0].def) === 6);
  ok("T4c re-run 0003 succeeds", (await tryExec(db, m0003)) === null);
  ok("T4d still exactly one allowlist each", (await allowlist(db, "public.scan_nutrients", "source")).length === 1 && (await allowlist(db, "public.scans", "data_source")).length === 1);

  // ---- T5 P2 runs read-only; privileges
  const before2 = await cols(db);
  await db.exec(p2);
  ok("T5 P2 is read-only", JSON.stringify(await cols(db)) === JSON.stringify(before2));
  const priv = (await db.query(`select t.tbl, r.rolname, has_table_privilege(r.rolname,t.tbl,'SELECT') s, has_table_privilege(r.rolname,t.tbl,'INSERT') i, has_table_privilege(r.rolname,t.tbl,'UPDATE') u, has_table_privilege(r.rolname,t.tbl,'DELETE') d from (values ('public.external_product_cache'),('public.saved_products'),('public.log_entries')) t(tbl) cross join pg_roles r where r.rolname in ('anon','authenticated','service_role')`)).rows;
  const p = (tbl, role) => priv.find((r) => r.tbl === tbl && r.rolname === role);
  const all = (r, v) => r.s === v && r.i === v && r.u === v && r.d === v;
  ok("T5b cache: anon none, authenticated none, service_role all",
    all(p("public.external_product_cache", "anon"), false) && all(p("public.external_product_cache", "authenticated"), false) && all(p("public.external_product_cache", "service_role"), true));
  ok("T5c saved/log: anon none, authenticated all, service_role all",
    ["public.saved_products", "public.log_entries"].every((t) => all(p(t, "anon"), false) && all(p(t, "authenticated"), true) && all(p(t, "service_role"), true)));
  ok("T5d PUBLIC has no grant on the 3 tables", (await one(db, "select count(*)::int c from information_schema.role_table_grants where table_schema='public' and table_name in ('external_product_cache','saved_products','log_entries') and grantee='PUBLIC'")).c === 0);
  const pol = (await db.query("select tablename, policyname, qual, with_check from pg_policies where schemaname='public' and tablename in ('log_entries','saved_products','external_product_cache')")).rows;
  const own = pol.find((x) => x.policyname === "own_log");
  ok("T5e own_log USING and WITH CHECK both enforce household AND owner", !!own && /my_household/.test(own.qual) && /is_owner/.test(own.qual) && /my_household/.test(own.with_check) && /is_owner/.test(own.with_check));
  ok("T5f no policy on external_product_cache", !pol.some((x) => x.tablename === "external_product_cache"));

  // ---- T6 RLS behaviour as real roles
  await db.exec(`insert into public.log_entries (household_id, profile_id, product_label, portion, nutrients_snapshot) values
    ('aaaaaaaa-0000-4000-8000-000000000001','bbbbbbbb-0000-4000-8000-000000000002','legacy member row','{}','{}');`); // as superuser: a non-owner row
  const insOwner = await asUser(db, U1, "insert into public.log_entries (household_id, profile_id, product_label, portion, nutrients_snapshot) values ('aaaaaaaa-0000-4000-8000-000000000001','bbbbbbbb-0000-4000-8000-000000000001','ok','{}','{}') returning id");
  ok("T6 owner can insert own log", !insOwner.error, insOwner.error);
  const insMember = await asUser(db, U1, "insert into public.log_entries (household_id, profile_id, product_label, portion, nutrients_snapshot) values ('aaaaaaaa-0000-4000-8000-000000000001','bbbbbbbb-0000-4000-8000-000000000002','no','{}','{}')");
  ok("T6b insert for a non-owner profile is denied", !!insMember.error);
  const selA = await asUser(db, U1, "select product_label from public.log_entries order by 1");
  ok("T6c SELECT returns only the owner-profile row (USING enforces owner)", JSON.stringify(selA.rows?.map((r) => r.product_label)) === '["ok"]', JSON.stringify(selA));
  const selB = await asUser(db, U2, "select count(*)::int c from public.log_entries");
  ok("T6d another household sees nothing", selB.rows?.[0]?.c === 0);
  const delMember = await asUser(db, U1, "delete from public.log_entries where product_label='legacy member row' returning id");
  ok("T6e DELETE cannot touch the non-owner row", (delMember.rows ?? []).length === 0);
  const cacheAuth = await asUser(db, U1, "select * from public.external_product_cache");
  ok("T6f authenticated cannot read external_product_cache", !!cacheAuth.error);
  await db.exec("set role anon;");
  const cacheAnon = await tryExec(db, "select * from public.external_product_cache");
  await db.exec("reset role;");
  ok("T6g anon cannot read external_product_cache", cacheAnon !== null);
  await db.exec("set role service_role;");
  const cacheSvc = await tryExec(db, "insert into public.external_product_cache (source,key,payload,api_version,retrieved_at) values ('open_food_facts','8901063139374','{}','v3.6',now()); select * from public.external_product_cache;");
  await db.exec("reset role;");
  ok("T6h service_role can write and read the cache", cacheSvc === null, cacheSvc ?? "");
  const savedOther = await asUser(db, U2, "insert into public.saved_products (household_id, scan_id) values ('aaaaaaaa-0000-4000-8000-000000000002','cccccccc-0000-4000-8000-000000000001')");
  ok("T6i cannot save another household's scan", !!savedOther.error);

  // ---- T7 rollback guard: a post-0001 value blocks the rollback, nothing changes
  await db.exec("delete from public.log_entries; insert into public.scan_nutrients (scan_id,nutrient_id,printed_name,declared_value,declared_unit,basis,source,extraction_state) values ('cccccccc-0000-4000-8000-000000000001','off','OFF',1,'g','per_100g','open_food_facts','external_record');");
  const colsBefore = await cols(db);
  const rbErr = await tryExec(db, rollback);
  await db.exec("rollback;").catch(() => {});
  ok("T7 rollback aborts when a row uses a post-0001 value", rbErr !== null, rbErr?.slice(0, 120)); console.log("   T7 diag:", rbErr?.slice(0, 170));
  ok("T7b ...and leaves the schema and data intact", JSON.stringify(await cols(db)) === JSON.stringify(colsBefore) && (await to_regclass(db, "public.external_product_cache")));
  await db.exec("delete from public.scan_nutrients where nutrient_id='off';");
  // ---- T8 clean rollback
  ok("T8 rollback succeeds when no post-0001 value is used", (await tryExec(db, rollback)) === null);
  ok("T8b back to the 0001 shape (new columns/tables gone, 3-value source, 6-value state)",
    !(await cols(db)).includes("data_source") && !(await to_regclass(db, "public.saved_products")) &&
      nVals((await allowlist(db, "public.scan_nutrients", "source"))[0].def) === 3 && nVals((await allowlist(db, "public.scan_nutrients", "extraction_state"))[0].def) === 6);
  ok("T8c rollback deleted no scans / nutrient rows", JSON.stringify(await counts(db)) === '{"s":3,"n":27}');
  ok("T8d migrations re-apply cleanly after rollback", (await tryExec(db, m0002)) === null && (await tryExec(db, m0003)) === null);
}
async function to_regclass(db, name) {
  return (await one(db, `select to_regclass('${name}') r`)).r !== null;
}

// ---- T9 unexpected constraints abort with a diagnostic and change nothing
for (const [label, sql] of [
  ["T9 unexpected single-column CHECK on source", "alter table public.scan_nutrients add constraint weird_source check (source <> 'x');"],
  ["T9b multi-column CHECK touching source", "alter table public.scan_nutrients add constraint multi check (source is not null or nutrient_id is not null);"],
  ["T9c unknown allowlist value set on source", "alter table public.scan_nutrients drop constraint scan_nutrients_source_check; alter table public.scan_nutrients add constraint scan_nutrients_source_check check (source in ('package_photo','user_correction','user_entry','mystery'));"],
]) {
  const db = await fresh();
  await db.exec(sql);
  const before = await cols(db);
  const err = await tryExec(db, m0002);
  await db.exec("rollback;").catch(() => {});
  ok(`${label} → 0002 aborts with diagnostic`, err !== null && /RAHASYA migration aborted/.test(err), err?.slice(0, 140)); console.log("   diag:", err?.slice(0, 170));
  ok(`${label} → nothing applied`, JSON.stringify(await cols(db)) === JSON.stringify(before) && !(await to_regclass(db, "public.log_entries")));
}

const failed = results.filter((r) => !r.pass);
for (const r of results) console.log(`${r.pass ? "PASS" : "FAIL"}  ${r.name}${!r.pass && r.detail ? "  — " + r.detail : ""}`);
console.log(`\n${results.length - failed.length}/${results.length} passed`);
process.exit(failed.length ? 1 : 0);
