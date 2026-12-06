// In-memory Postgres (PGlite) dry run of 0004_share_links.sql on top of 0001→0003. NEVER touches Supabase.
// Run from a temp folder: npm i @electric-sql/pglite@0.3 && node pglite-0004.mjs <app>/supabase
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
const H = "a".repeat(64);
const results = [];
const ok = (name, cond, detail = "") => results.push({ name, pass: !!cond, detail });
const err = async (db, sql) => {
  try {
    await db.exec(sql);
    return null;
  } catch (e) {
    await db.exec("rollback;").catch(() => {});
    return String(e.message ?? e);
  }
};
const ins = (hash, extra = "", payload = `'{"store":"x","facts":[]}'`) =>
  `insert into public.share_links (token_hash, owner_id, kind, payload, expires_at${extra ? ", created_at" : ""}) values ('${hash}', '${U1}', 'bill_card', ${payload}::jsonb, now() + interval '7 days'${extra});`;

const db = new PGlite();
await db.exec(SUPA);
await db.exec(read("migrations/0001_init.sql").replace(/create extension if not exists pgcrypto;/i, ""));
await db.exec(`insert into auth.users (id) values ('${U1}');`);
for (const m of ["0002_p1_log_share_off.sql", "0003_discovery.sql"]) await db.exec(read(`migrations/${m}`));
const m4 = read("migrations/0004_share_links.sql");
ok("0004 applies after 0001→0003", (await err(db, m4)) === null);
ok("0004 re-runs cleanly", (await err(db, m4)) === null);
ok("RLS is on", (await db.query("select relrowsecurity r from pg_class where oid='public.share_links'::regclass")).rows[0].r === true);

ok("service_role can insert a hashed link", (await err(db, `set role service_role; ${ins(H)} reset role;`)) === null);
await db.exec("reset role;");
for (const role of ["anon", "authenticated"]) {
  const r = await err(db, `set role ${role}; select * from public.share_links;`);
  await db.exec("reset role;").catch(() => {});
  ok(`${role} cannot read share_links`, r && /permission denied/.test(r), r);
  const w = await err(db, `set role ${role}; ${ins("b".repeat(64))}`);
  await db.exec("reset role;").catch(() => {});
  ok(`${role} cannot insert share_links`, w && /permission denied/.test(w), w);
}
ok("raw (non-hash) token refused", (await err(db, ins("not-a-hash"))) !== null);
ok("expiry beyond 30 days refused", (await err(db, `insert into public.share_links (token_hash, owner_id, kind, payload, expires_at) values ('${"c".repeat(64)}', '${U1}', 'bill_card', '{}'::jsonb, now() + interval '31 days');`)) !== null);
ok("already-expired link refused at insert", (await err(db, `insert into public.share_links (token_hash, owner_id, kind, payload, expires_at) values ('${"d".repeat(64)}', '${U1}', 'bill_card', '{}'::jsonb, now() - interval '1 minute');`)) !== null);
ok("payload with a phone / family key refused", (await err(db, ins("e".repeat(64), "", `'{"phone":"9876543210"}'`))) !== null && (await err(db, ins("f".repeat(64), "", `'{"members":[]}'`))) !== null);
ok("unknown kind refused", (await err(db, `insert into public.share_links (token_hash, owner_id, kind, payload, expires_at) values ('${"1".repeat(64)}', '${U1}', 'family', '{}'::jsonb, now() + interval '1 day');`)) !== null);
ok("revocation is an update (row kept for audit)", (await err(db, `update public.share_links set revoked_at = now() where token_hash = '${H}';`)) === null && (await db.query(`select revoked_at is not null r from public.share_links where token_hash='${H}'`)).rows[0].r);
const scansBefore = (await db.query("select count(*)::int n from public.scans")).rows[0].n;
ok("rollback drops only share_links", (await err(db, read("rollback/0004_rollback.sql"))) === null && (await db.query("select to_regclass('public.share_links') r")).rows[0].r === null && (await db.query("select count(*)::int n from public.scans")).rows[0].n === scansBefore);
ok("0004 re-applies after rollback", (await err(db, m4)) === null);

const failed = results.filter((r) => !r.pass);
for (const r of results) console.log(`${r.pass ? "PASS" : "FAIL"}  ${r.name}${!r.pass && r.detail ? "  — " + r.detail : ""}`);
console.log(`\n${results.length - failed.length}/${results.length} passed`);
process.exit(failed.length ? 1 : 0);
