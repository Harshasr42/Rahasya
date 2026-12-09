// In-memory Postgres (PGlite) dry run of 0005_saved_alternatives.sql, once on 0001 alone and once on 0001→0004.
// NEVER touches Supabase. Run from a temp folder: npm i @electric-sql/pglite@0.3 && node pglite-0005.mjs <app>/supabase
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
const H1 = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const H2 = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const results = [];

async function run(label, earlier) {
  const ok = (name, cond, detail = "") => results.push({ name: `[${label}] ${name}`, pass: !!cond, detail });
  const db = new PGlite();
  const err = async (sql) => {
    try {
      await db.exec(sql);
      return null;
    } catch (e) {
      await db.exec("rollback;").catch(() => {});
      return String(e.message ?? e);
    }
  };
  const as = async (user, sql) => {
    const e = await err(`set role authenticated; select set_config('request.jwt.claim.sub', '${user}', false); ${sql}`);
    await db.exec("reset role;").catch(() => {});
    return e;
  };
  const queryAs = async (user, sql) => {
    await db.exec(`set role authenticated; select set_config('request.jwt.claim.sub', '${user}', false);`);
    const r = await db.query(sql);
    await db.exec("reset role;");
    return r;
  };
  const ins = (household, { ref = "off:1", alt = "8901063139374", source = "open_food_facts", goal = "sodium", snapshot = `{"v":1}`, saved = "now()", feedback = "null" } = {}) =>
    `insert into public.saved_alternatives (household_id, original_ref, alternative_source, alternative_ref, goal, snapshot, saved_at, feedback) values ('${household}', '${ref}', '${source}', '${alt}', '${goal}', '${snapshot}'::jsonb, ${saved}, ${feedback});`;
  const count = async () => (await db.query("select count(*)::int n from public.saved_alternatives")).rows[0].n;

  await db.exec(SUPA);
  await db.exec(read("migrations/0001_init.sql").replace(/create extension if not exists pgcrypto;/i, ""));
  for (const m of earlier) await db.exec(read(`migrations/${m}`));
  await db.exec(`insert into auth.users (id) values ('${U1}'), ('${U2}'); insert into public.households (id, owner_id) values ('${H1}', '${U1}'), ('${H2}', '${U2}');`);

  const m5 = read("migrations/0005_saved_alternatives.sql");
  ok("applies", (await err(m5)) === null);
  ok("re-runs cleanly", (await err(m5)) === null);
  ok("RLS is on", (await db.query("select relrowsecurity r from pg_class where oid='public.saved_alternatives'::regclass")).rows[0].r === true);

  ok("owner can insert", (await as(U1, ins(H1))) === null);
  ok("owner reads own row", (await queryAs(U1, "select * from public.saved_alternatives")).rows.length === 1);
  ok("other household reads nothing", (await queryAs(U2, "select * from public.saved_alternatives")).rows.length === 0);
  ok("other household cannot insert as the owner", (await as(U2, ins(H1, { ref: "off:2" }))) !== null);
  await as(U2, "update public.saved_alternatives set feedback = 'like';");
  ok("other household cannot update", (await db.query("select feedback from public.saved_alternatives")).rows[0].feedback === null);
  await as(U2, "delete from public.saved_alternatives;");
  ok("other household cannot delete", (await count()) === 1);
  await as(U1, `update public.saved_alternatives set household_id = '${H2}';`);
  ok("a row cannot be moved to another household", (await db.query("select household_id h from public.saved_alternatives")).rows[0].h === H1);
  const anon = await err(`set role anon; select * from public.saved_alternatives;`);
  await db.exec("reset role;").catch(() => {});
  ok("anon cannot read", anon && /permission denied/.test(anon), anon);

  ok("duplicate refused", (await err(ins(H1))) !== null);
  ok("same pair for another goal allowed", (await err(ins(H1, { goal: "fibre" }))) === null);
  ok("feedback-only row allowed", (await err(ins(H1, { ref: "off:3", saved: "null", feedback: "'not_relevant'" }))) === null);
  ok("empty row refused", (await err(ins(H1, { ref: "off:4", saved: "null" }))) !== null);
  ok("unknown source refused", (await err(ins(H1, { ref: "off:5", source: "guess" }))) !== null);
  ok("unknown goal refused", (await err(ins(H1, { ref: "off:6", goal: "calories" }))) !== null);
  ok("unknown feedback refused", (await err(ins(H1, { ref: "off:7", feedback: "'love'" }))) !== null);
  ok("family / health keys refused", (await err(ins(H1, { ref: "off:8", snapshot: `{"members":[]}` }))) !== null && (await err(ins(H1, { ref: "off:9", snapshot: `{"health":1}` }))) !== null);
  ok("oversized snapshot refused", (await err(ins(H1, { ref: "off:10", snapshot: `{"v":"${"x".repeat(33000)}"}` }))) !== null);

  await db.exec(ins(H2, { ref: "off:other" }));
  await db.exec(`delete from public.households where id = '${H1}';`);
  ok("household delete cascades only its rows", (await count()) === 1);
  ok("rollback drops the table, keeps households", (await err(read("rollback/0005_rollback.sql"))) === null && (await db.query("select to_regclass('public.saved_alternatives') r")).rows[0].r === null && (await db.query("select count(*)::int n from public.households")).rows[0].n === 1);
  ok("re-applies after rollback", (await err(m5)) === null);
}

await run("0001", []);
await run("0001-0004", ["0002_p1_log_share_off.sql", "0003_discovery.sql", "0004_share_links.sql"]);

const failed = results.filter((r) => !r.pass);
for (const r of results) console.log(`${r.pass ? "PASS" : "FAIL"}  ${r.name}${!r.pass && r.detail ? "  — " + r.detail : ""}`);
console.log(`\n${results.length - failed.length}/${results.length} passed`);
process.exit(failed.length ? 1 : 0);
