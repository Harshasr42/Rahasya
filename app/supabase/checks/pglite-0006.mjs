// In-memory Postgres (PGlite) dry run of 0006_households_quota_protect.sql, on 0001 alone and on 0001→0005.
// NEVER touches Supabase. Run from a temp folder: npm i @electric-sql/pglite@0.3 && node pglite-0006.mjs <app>/supabase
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
const results = [];

async function run(label, later) {
  const ok = (name, cond, detail = "") => results.push({ name: `[${label}] ${name}`, pass: !!cond, detail });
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
  const denied = async (name, sql, role = "authenticated") => {
    const r = await as(role, U1, sql);
    ok(name, r.error && /permission denied/.test(r.error), r.error ?? "was allowed");
  };
  const house = async (user) => (await db.query(`select * from public.households where owner_id = '${user}'`)).rows[0];

  await db.exec(SUPA);
  await db.exec(read("migrations/0001_init.sql").replace(/create extension if not exists pgcrypto;/i, ""));
  for (const m of later) await db.exec(read(`migrations/${m}`));
  await db.exec(`insert into auth.users (id) values ('${U1}'), ('${U2}'), ('${U3}'); insert into public.households (owner_id) values ('${U1}'), ('${U2}');`);
  const H1 = (await house(U1)).id;

  ok("before: the owner can raise ai_limit (the hole)", (await as("authenticated", U1, "update public.households set ai_limit = 999 returning id")).rows.length === 1);
  await db.exec("update public.households set ai_limit = 30");

  const m6 = read("migrations/0006_households_quota_protect.sql");
  const apply = async (sql) => db.exec(sql).then(() => true, () => false);
  ok("applies", await apply(m6));
  ok("re-runs cleanly", await apply(m6));

  await denied("cannot change ai_limit", "update public.households set ai_limit = 999");
  await denied("cannot change ai_used", "update public.households set ai_used = 0");
  await denied("cannot change ai_window_start (would reset the day)", "update public.households set ai_window_start = '2000-01-01'");
  await denied("cannot delete the household (would reset the quota)", "delete from public.households");
  await denied("cannot truncate", "truncate public.households cascade");
  await denied("anon cannot insert", `insert into public.households (owner_id) values ('${U3}')`, "anon");
  for (const col of ["ai_limit", "ai_used", "ai_window_start"]) {
    const value = col === "ai_window_start" ? "'2999-01-01'" : "999";
    const r = await as("authenticated", U3, `insert into public.households (owner_id, ${col}) values ('${U3}', ${value})`);
    ok(`cannot create a household with its own ${col}`, r.error && /permission denied/.test(r.error), r.error ?? "was allowed");
  }

  const created = await as("authenticated", U3, `insert into public.households (owner_id) values ('${U3}') returning id`);
  ok("the app can still create a household (owner_id only)", created.rows.length === 1, created.error);
  ok("the new household has the default quota", (await house(U3)).ai_limit === 30 && (await house(U3)).ai_used === 0);
  ok("cannot create one for someone else", (await as("authenticated", U1, `insert into public.households (owner_id) values ('${U2}')`)).error);
  ok("the app can still read its own household", (await as("authenticated", U1, "select id from public.households")).rows.map((r) => r.id).join() === H1);

  const quota = async (user, h) => (await as("authenticated", user, `select public.use_ai_quota('${h}') q`)).rows[0]?.q;
  ok("use_ai_quota still counts", (await quota(U1, H1)) === true && (await house(U1)).ai_used === 1);
  await db.exec(`update public.households set ai_limit = 2 where id = '${H1}'`);
  ok("use_ai_quota stops at the limit", (await quota(U1, H1)) === true && (await quota(U1, H1)) === false && (await house(U1)).ai_used === 2);
  await db.exec(`update public.households set ai_window_start = current_date - 1 where id = '${H1}'`);
  ok("use_ai_quota resets on a new day", (await quota(U1, H1)) === true && (await house(U1)).ai_used === 1);
  ok("another user cannot spend this quota", (await quota(U2, H1)) === false && (await house(U1)).ai_used === 1);
  ok("the service role can still change a limit", (await as("service_role", U1, `update public.households set ai_limit = 50 where id = '${H1}' returning id`)).rows.length === 1);
  const list = await as("authenticated", U1, "select count(*) from public.list_items");
  ok("household-scoped tables still work", !list.error, list.error);

  await db.exec(`delete from auth.users where id = '${U2}'`);
  ok("deleting an auth user still removes its household", !(await house(U2)));
  ok("rollback restores the old privileges", (await apply(read("rollback/0006_rollback.sql"))) && !(await as("authenticated", U1, "update public.households set ai_used = 0")).error);
  ok("re-applies after rollback", (await apply(m6)) && !!(await as("authenticated", U1, "update public.households set ai_used = 0")).error);
}

await run("0001", []);
await run("0001-0005", ["0002_p1_log_share_off.sql", "0003_discovery.sql", "0004_share_links.sql", "0005_saved_alternatives.sql"]);

const failed = results.filter((r) => !r.pass);
for (const r of results) console.log(`${r.pass ? "PASS" : "FAIL"}  ${r.name}${!r.pass && r.detail ? "  — " + r.detail : ""}`);
console.log(`\n${results.length - failed.length}/${results.length} passed`);
process.exit(failed.length ? 1 : 0);
