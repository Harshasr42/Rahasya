// In-memory Postgres (PGlite) dry run of 0007_shared_catalogue.sql on 0001→0006. NEVER touches Supabase.
// Run from a temp folder: npm i @electric-sql/pglite@0.3 && node pglite-0007.mjs <app>/supabase
// PGlite is not Supabase: a staging run of P0007_check.sql (plus the scripted role checks) is still required.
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
const U3 = "33333333-3333-4333-8333-333333333333";
const GTIN = "08901063011236";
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
const nutrients = (sugar) => JSON.stringify([{ nutrientId: "total_sugars", value: sugar, unit: "g", basis: "per_100g" }]);
const contribute = (user, cid, sugar = "25", extra = "") =>
  as("authenticated", user, `insert into public.contributions (contributor_id, barcode, pack_qty, pack_unit, variant_key, market, preparation, name, nutrients, method${extra ? ", status" : ""})
    values ('${cid}', '${GTIN}', 100, 'g', '', 'INDIA', 'as_sold', 'Marie Gold', '${nutrients(sugar)}', 'label_photo'${extra ? `, '${extra}'` : ""}) returning id`);

await db.exec(SUPA);
await db.exec(read("migrations/0001_init.sql").replace(/create extension if not exists pgcrypto;/i, ""));
for (const m of ["0002_p1_log_share_off.sql", "0003_discovery.sql", "0004_share_links.sql", "0005_saved_alternatives.sql", "0006_households_quota_protect.sql"]) await db.exec(read(`migrations/${m}`));
await db.exec(`insert into auth.users (id, created_at) values ('${U1}', now() - interval '30 days'), ('${U2}', now() - interval '30 days'), ('${U3}', now() - interval '1 day');`);
await db.exec(`insert into public.external_product_cache (source, key, payload, api_version, retrieved_at) values ('open_food_facts', '${GTIN}', '{}', 'v3', now())`);

const m7 = read("migrations/0007_shared_catalogue.sql");
ok("applies on 0001→0006", await apply(m7));
ok("re-runs cleanly", await apply(m7));
ok("existing cache rows get licence ODbL-1.0", (await db.query("select licence from public.external_product_cache")).rows[0]?.licence === "ODbL-1.0");

// contributors
const c1 = (await as("authenticated", U1, "select public.my_contributor() id")).rows[0]?.id;
const c2 = (await as("authenticated", U2, "select public.my_contributor() id")).rows[0]?.id;
ok("my_contributor() creates one row per user", c1 && c2 && c1 !== c2 && (await as("authenticated", U1, "select public.my_contributor() id")).rows[0]?.id === c1);
ok("anon cannot get a contributor id", !!(await as("anon", "", "select public.my_contributor()")).error);
ok("a user sees only their own contributor row", (await as("authenticated", U1, "select id from public.contributors")).rows.length === 1);

// contributions: insert only as yourself, not blocked, unconfirmed
const ins = await contribute(U1, c1);
ok("insert as yourself works", !ins.error && ins.rows.length === 1, ins.error);
ok("insert with someone else's contributor id is refused", !!(await contribute(U1, c2)).error);
ok("insert with status 'agreed' is refused", /permission denied/.test((await contribute(U1, c1, "25", "agreed")).error ?? ""));
ok("anon cannot insert", !!(await as("anon", "", `insert into public.contributions (contributor_id, barcode, pack_qty, pack_unit, market, preparation, name, nutrients, method) values ('${c1}', '${GTIN}', 100, 'g', 'INDIA', 'as_sold', 'x', '${nutrients("1")}', 'typed')`)).error);
ok("a non-GTIN barcode is refused by the database", !!(await as("authenticated", U1, `insert into public.contributions (contributor_id, barcode, pack_qty, pack_unit, market, preparation, name, nutrients, method) values ('${c1}', '12345', 100, 'g', 'INDIA', 'as_sold', 'x', '${nutrients("1")}', 'typed')`)).error);
ok("pack_qty 0 is refused", !!(await as("authenticated", U1, `insert into public.contributions (contributor_id, barcode, pack_qty, pack_unit, market, preparation, name, nutrients, method) values ('${c1}', '${GTIN}', 0, 'g', 'INDIA', 'as_sold', 'x', '${nutrients("1")}', 'typed')`)).error);
await db.exec(`update public.contributors set blocked_at = now() where id = '${c2}'`);
ok("a blocked contributor cannot insert", !!(await contribute(U2, c2)).error);
await db.exec(`update public.contributors set blocked_at = null where id = '${c2}'`);
ok("a user cannot update or delete contributions", !!(await as("authenticated", U1, "update public.contributions set status = 'agreed'")).error && !!(await as("authenticated", U1, "delete from public.contributions")).error);

// public read never exposes contributor_id; rejected rows are hidden
ok("anon reads public columns", (await as("anon", "", "select id, nutrients, status from public.contributions")).rows.length === 1);
ok("anon cannot read contributor_id", /permission denied/.test((await as("anon", "", "select contributor_id from public.contributions")).error ?? ""));
ok("signed-in cannot read contributor_id", /permission denied/.test((await as("authenticated", U2, "select contributor_id from public.contributions")).error ?? ""));
ok("select * is refused (it includes contributor_id)", !!(await as("anon", "", "select * from public.contributions")).error);
await contribute(U2, c2, "26");
await db.exec(`update public.contributions set status = 'rejected' where nutrients::text like '%26%'`);
ok("rejected rows are hidden from the public", (await as("anon", "", "select id from public.contributions")).rows.length === 1);
const mine = await as("authenticated", U2, "select contributor_id from public.my_contributions()");
ok("my_contributions() returns own rows with the contributor id", mine.rows.length === 1 && mine.rows[0].contributor_id === c2, mine.error);

// consensus pool and publishing (service role)
const pool = await as("service_role", "", `select * from public.consensus_pool('${GTIN}', 100, 'g', '', 'INDIA', 'as_sold')`);
ok("consensus_pool returns the account creation time", pool.rows.length === 2 && pool.rows.every((r) => r.account_created_at), pool.error);
ok("signed-in cannot call consensus_pool or publish_consensus", !!(await as("authenticated", U1, `select * from public.consensus_pool('${GTIN}', 100, 'g', '', 'INDIA', 'as_sold')`)).error && !!(await as("authenticated", U1, "select public.publish_consensus('{}')")).error);
const cidU1 = ins.rows[0].id;
const payload = (vs) => JSON.stringify({
  key: { barcode: GTIN, pack_qty: "100", pack_unit: "g", variant_key: "", market: "INDIA", preparation: "as_sold" },
  status_updates: [{ id: cidU1, status: "agreed" }],
  version: { basis: "community_agreement", name: "Marie Gold", brand: "Britannia", variant: null, category_tags: ["en:biscuits"], nutrients: JSON.parse(nutrients("25")), value_sources: vs, evidence: [{ nutrient_id: "total_sugars", contribution_id: cidU1 }] },
});
const pub = await as("service_role", "", `select public.publish_consensus('${payload({ total_sugars: { basis: "community_agreement", agreeing: 1 } })}') id`);
ok("publish_consensus creates version 1 with evidence", !pub.error && (await db.query("select version from public.catalogue_versions")).rows[0]?.version === 1, pub.error);
ok("the agreeing contribution is marked agreed", (await db.query(`select status from public.contributions where id = '${cidU1}'`)).rows[0]?.status === "agreed");
const pub2 = await as("service_role", "", `select public.publish_consensus('${payload({ total_sugars: { basis: "community_agreement", agreeing: 1 } })}') id`);
ok("a second publish gets version 2 (older one untouched)", !pub2.error && (await db.query("select max(version) v, count(*) n from public.catalogue_versions")).rows[0].v === 2);
const vid = pub.rows[0]?.id;
ok("value_sources with an id is refused", !!(await as("service_role", "", `select public.publish_consensus('${payload({ total_sugars: { basis: "community_agreement", agreeing: 1, contribution: cidU1 } })}')`)).error);
ok("service role cannot UPDATE a version", /immutable/.test((await as("service_role", "", `update public.catalogue_versions set name = 'x' where id = '${vid}'`)).error ?? ""));
ok("service role cannot DELETE a version", /immutable/.test((await as("service_role", "", `delete from public.catalogue_versions where id = '${vid}'`)).error ?? ""));
ok("owner cannot TRUNCATE versions", /immutable/.test(await db.exec("truncate public.catalogue_versions cascade").then(() => "", (e) => String(e.message))));
ok("anon reads versions", (await as("anon", "", "select id, nutrients, value_sources from public.catalogue_versions")).rows.length === 2);
ok("signed-in cannot write versions", !!(await as("authenticated", U1, `insert into public.catalogue_versions (version, barcode, pack_qty, pack_unit, market, preparation, name, basis, nutrients, value_sources) values (9, '${GTIN}', 100, 'g', 'INDIA', 'as_sold', 'x', 'admin', '[{}]', '{}')`)).error);
ok("signed-in cannot read version_evidence or the status view", !!(await as("authenticated", U1, "select * from public.version_evidence")).error && !!(await as("authenticated", U1, "select * from public.catalogue_version_status")).error);
const st = await as("service_role", "", `select * from public.catalogue_version_status where version_id = '${vid}'`);
ok("status view: evidence intact before delete", st.rows[0]?.remaining_evidence === 1 && st.rows[0]?.evidence_reduced === false, JSON.stringify(st.rows[0] ?? st.error));

// privacy delete
const del = await as("authenticated", U1, "select public.delete_my_contributions() n");
ok("delete_my_contributions removes the caller's contributions", !del.error && del.rows[0]?.n === 1 && (await db.query(`select count(*)::int n from public.contributions where id = '${cidU1}'`)).rows[0].n === 0, del.error);
ok("…and the contributor row", (await db.query(`select count(*)::int n from public.contributors where user_id = '${U1}'`)).rows[0].n === 0);
ok("…and its evidence rows", (await db.query(`select count(*)::int n from public.version_evidence where contribution_id = '${cidU1}'`)).rows[0].n === 0);
ok("published versions keep their facts", (await db.query("select count(*)::int n from public.catalogue_versions")).rows[0].n === 2);
const st2 = await as("service_role", "", `select * from public.catalogue_version_status where version_id = '${vid}'`);
ok("status view now reports the evidence as reduced", st2.rows[0]?.remaining_evidence === 0 && st2.rows[0]?.evidence_reduced === true, JSON.stringify(st2.rows[0] ?? st2.error));
await db.exec(`delete from auth.users where id = '${U2}'`);
ok("deleting an auth user removes their contributor and contributions", (await db.query("select count(*)::int n from public.contributors")).rows[0].n === 0 && (await db.query("select count(*)::int n from public.contributions")).rows[0].n === 0);

// search picks
ok("signed-in cannot record a pick", !!(await as("authenticated", U3, "select public.record_pick(array['marie','gold'], 'cat:1')")).error);
ok("anon cannot read search picks", !!(await as("anon", "", "select * from public.search_picks")).error);
await as("service_role", "", "select public.record_pick(array['marie','gold'], 'cat:1')");
await as("service_role", "", "select public.record_pick(array['gold','marie'], 'cat:1')");
const picks = (await db.query("select terms, count from public.search_picks")).rows;
ok("picks are counted per sorted term set (no user, IP or session column)", picks.length === 1 && picks[0].terms === "gold marie" && picks[0].count === 2);
ok("more than 5 terms is refused", !!(await as("service_role", "", "select public.record_pick(array['a','b','c','d','e','f'], 'cat:1')")).error);
ok("a term with a space is refused", !!(await as("service_role", "", "select public.record_pick(array['a b'], 'cat:1')")).error);
await db.exec("insert into public.search_picks (terms, result_key, day) values ('old', 'cat:2', current_date - 91)");
await as("service_role", "", "select public.record_pick(array['marie'], 'cat:1')");
ok("rows older than 90 days are pruned", (await db.query("select count(*)::int n from public.search_picks where terms = 'old'")).rows[0].n === 0);
ok("search_picks has no user, IP or session column", (await db.query("select column_name from information_schema.columns where table_name = 'search_picks'")).rows.every((r) => ["terms", "result_key", "day", "count"].includes(r.column_name)));

// the staging check script itself: every row must read ok
const chk = await db.query(read("checks/P0007_check.sql").replace(/^begin transaction read only;|^rollback;/gim, "").replace(/;\s*$/, ""));
const bad = chk.rows.filter((r) => r.ok !== true);
ok(`P0007_check.sql: all ${chk.rows.length} rows ok`, chk.rows.length >= 29 && bad.length === 0, JSON.stringify(bad));

// rollback
ok("rollback applies", await apply(read("rollback/0007_rollback.sql")));
ok("rollback leaves the OFF cache rows", (await db.query("select count(*)::int n from public.external_product_cache")).rows[0].n === 1);
ok("re-applies after rollback", await apply(m7));

const failed = results.filter((r) => !r.pass);
for (const r of results) console.log(`${r.pass ? "PASS" : "FAIL"}  ${r.name}${!r.pass && r.detail ? "  — " + r.detail : ""}`);
console.log(`\n${results.length - failed.length}/${results.length} passed`);
process.exit(failed.length ? 1 : 0);
