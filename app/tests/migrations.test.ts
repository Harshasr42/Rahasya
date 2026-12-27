// Static safety checks on the SQL files (the behavioural dry run is supabase/checks/pglite-dryrun.mjs).
import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";

const dir = path.resolve(__dirname, "../supabase");
const read = (p: string) => fs.readFileSync(path.join(dir, p), "utf8");
const strip = (sql: string) => sql.replace(/--[^\n]*/g, ""); // ignore comments
const m2 = strip(read("migrations/0002_p1_log_share_off.sql"));
const m3 = strip(read("migrations/0003_discovery.sql"));
const rb = strip(read("rollback/0002_0003_rollback.sql"));
const p1 = strip(read("checks/P1_precheck.sql"));
const p2 = strip(read("checks/P2_postcheck.sql"));

describe("migrations 0002 / 0003", () => {
  for (const [name, sql] of [["0002", m2], ["0003", m3]] as const) {
    it(`${name} is one transaction`, () => {
      expect(sql.trim().startsWith("begin;")).toBe(true);
      expect(sql.trim().endsWith("commit;")).toBe(true);
      expect(sql.match(/\bcommit;/g)).toHaveLength(1);
    });
    it(`${name} locks before inspecting constraints and aborts on the unexpected`, () => {
      const lock = sql.indexOf("lock table %s in access exclusive mode");
      expect(lock).toBeGreaterThan(-1);
      expect(lock).toBeLessThan(sql.indexOf("from pg_constraint c"));
      expect(sql).toMatch(/pg_get_constraintdef/);
      expect(sql).toMatch(/raise exception 'RAHASYA migration aborted: multi-column CHECK/);
      expect(sql).toMatch(/raise exception 'RAHASYA migration aborted: unexpected CHECK/);
      expect(sql).toMatch(/raise exception 'RAHASYA migration aborted: CHECK % on %\.% has an unknown value set/);
    });
    it(`${name} asserts existing row counts before commit`, () => {
      expect(sql).toMatch(/create temp table rahasya_counts on commit drop/);
      expect(sql).toMatch(/row counts changed/);
    });
    it(`${name} never deletes or rewrites existing data`, () => {
      expect(sql).not.toMatch(/\bdelete\s+from\b|\btruncate\b|\bdrop\s+table\b|\bdrop\s+column\b|\bupdate\s+public\./i);
    });
    it(`${name} policies are re-runnable`, () => {
      for (const p of sql.matchAll(/create policy (\w+) on ([\w.]+)/g)) expect(sql).toContain(`drop policy if exists ${p[1]} on ${p[2]}`);
      expect(sql).not.toMatch(/create table (?!if not exists)/);
    });
  }
  it("own_log enforces household AND owner profile in USING and WITH CHECK", () => {
    const pol = m2.slice(m2.indexOf("create policy own_log"), m2.indexOf(";", m2.indexOf("create policy own_log")));
    const [using, check] = pol.split("with check");
    for (const part of [using, check]) {
      expect(part).toMatch(/household_id = public\.my_household\(\)/);
      expect(part).toMatch(/profile_id in \(select id from public\.profiles where household_id = public\.my_household\(\) and is_owner\)/);
    }
  });
  it("privileges: cache service-role only; saved/log authenticated + service_role; anon/PUBLIC revoked", () => {
    expect(m3).toMatch(/revoke all on table public\.external_product_cache from public, anon, authenticated;/);
    expect(m3).toMatch(/grant select, insert, update, delete on table public\.external_product_cache to service_role;/);
    expect(m3).toMatch(/revoke all on table public\.saved_products from public, anon;/);
    expect(m3).toMatch(/grant select, insert, update, delete on table public\.saved_products to authenticated, service_role;/);
    expect(m2).toMatch(/revoke all on table public\.log_entries from public, anon;/);
    expect(m2).toMatch(/grant select, insert, update, delete on table public\.log_entries to authenticated, service_role;/);
    expect(m3).not.toMatch(/create policy \w+ on public\.external_product_cache/);
  });
});

describe("rollback and checks", () => {
  it("rollback is outside migrations/, atomic, guarded, and never deletes rows of 0001 tables", () => {
    expect(fs.existsSync(path.join(dir, "migrations/0002_0003_rollback.sql"))).toBe(false);
    expect(rb.trim().startsWith("begin;")).toBe(true);
    expect(rb.trim().endsWith("commit;")).toBe(true);
    expect(rb).not.toMatch(/\bdelete\s+from\b|\btruncate\b/i);
    for (const t of rb.matchAll(/drop table if exists public\.(\w+)/g)) expect(["external_product_cache", "saved_products", "log_entries"]).toContain(t[1]);
    expect(rb).toMatch(/row counts changed/);
  });
  it("P1 and P2 are read-only (SELECT only)", () => {
    for (const raw of [p1, p2]) {
      const sql = raw.replace(/'(?:[^']|'')*'/g, "''"); // keywords inside string literals (e.g. 'DELETE') don't count
      expect(sql).not.toMatch(/\b(insert|update|delete|alter|drop|create|grant|revoke|truncate)\b/i);
      expect(sql).toMatch(/\bselect\b/i);
    }
  });
});

describe("migration 0004 share links (static; behaviour: supabase/checks/pglite-0004.mjs)", () => {
  const m4 = strip(read("migrations/0004_share_links.sql"));
  it("one transaction, re-runnable, never touches 0001–0003 tables", () => {
    expect(m4.trim().startsWith("begin;")).toBe(true);
    expect(m4.trim().endsWith("commit;")).toBe(true);
    expect(m4).toMatch(/create table if not exists public\.share_links/);
    expect(m4).not.toMatch(/\bdrop\s|\bdelete\s+from\b|\btruncate\b/i); // "on delete cascade" is the only delete
    expect(m4).not.toMatch(/alter table public\.(scans|scan_nutrients|households|profiles|log_entries)/i);
  });
  it("stores a SHA-256 hex hash, never the token; expiry ≤ 30 days; revocable", () => {
    expect(m4).toMatch(/token_hash\s+text primary key check \(token_hash ~ '\^\[0-9a-f\]\{64\}\$'\)/);
    expect(m4).not.toMatch(/\btoken\s+text/);
    expect(m4).toMatch(/interval '30 days'/);
    expect(m4).toMatch(/revoked_at\s+timestamptz/);
  });
  it("RLS on, no client privileges, no policies; personal keys refused", () => {
    expect(m4).toMatch(/enable row level security/);
    expect(m4).toMatch(/revoke all on table public\.share_links from public, anon, authenticated/);
    expect(m4).not.toMatch(/create policy/i);
    for (const k of ["phone", "members", "family", "health", "allergens"]) expect(m4).toContain(`'${k}'`);
  });
});

describe("migration 0007 shared catalogue (static; behaviour: supabase/checks/pglite-0007.mjs)", () => {
  const m7 = strip(read("migrations/0007_shared_catalogue.sql"));
  const r7 = strip(read("rollback/0007_rollback.sql"));
  const tables = ["contributors", "contributions", "catalogue_versions", "version_evidence", "version_reviews", "search_picks"];
  it("one transaction; never alters household, scan or log tables", () => {
    expect(m7.trim().startsWith("begin;")).toBe(true);
    expect(m7.trim().endsWith("commit;")).toBe(true);
    expect(m7).not.toMatch(/alter table public\.(scans|scan_nutrients|households|profiles|log_entries|catalogue_products)/i);
    expect(m7).not.toMatch(/\bdelete\s+from\s+public\.(?!search_picks|contributors)/i);
  });
  it("every new table: RLS on and all client privileges revoked first", () => {
    for (const t of tables) {
      expect(m7, t).toMatch(new RegExp(`alter table public\\.${t} enable row level security`));
      expect(m7, t).toMatch(new RegExp(`revoke all on table public\\.${t} from public, anon, authenticated`));
    }
  });
  it("contributor_id is never in the public column grant; versions are immutable; no ids in value_sources", () => {
    const pub = /grant select \(([^)]*)\)\s+on public\.contributions to anon, authenticated/.exec(m7)?.[1] ?? "";
    expect(pub).toContain("nutrients");
    expect(pub).not.toContain("contributor_id");
    expect(m7).toMatch(/before update or delete on public\.catalogue_versions/);
    expect(m7).toMatch(/before truncate on public\.catalogue_versions/);
    expect(m7).toMatch(/value_sources::text !~\* '\[0-9a-f\]\{8\}-/);
  });
  it("search_picks holds no user, IP or session column", () => {
    const def = /create table if not exists public\.search_picks \(([\s\S]*?)\n\);/.exec(m7)?.[1] ?? "";
    expect(def).not.toMatch(/user|ip\b|session|household/i);
  });
  it("the rollback drops what 0007 created and keeps the OFF cache rows", () => {
    for (const t of tables) expect(r7).toContain(`drop table if exists public.${t}`);
    expect(r7).not.toMatch(/drop table if exists public\.external_product_cache/);
  });
});

describe("migration 0009 product resolver (static; behaviour: supabase/checks/pglite-0009.mjs)", () => {
  const m9 = strip(read("migrations/0009_product_resolver.sql"));
  const r9 = strip(read("rollback/0009_rollback.sql"));
  it("one transaction; never touches household, scan, log or curated tables, and deletes no rows", () => {
    for (const sql of [m9, r9]) {
      expect(sql.trim().startsWith("begin;")).toBe(true);
      expect(sql.trim().endsWith("commit;")).toBe(true);
      expect(sql).not.toMatch(/alter table public\.(scans|scan_nutrients|households|profiles|log_entries|catalogue_products)/i);
      expect(sql).not.toMatch(/\bdelete\s+from\b|\btruncate\b/i);
    }
  });
  it("the search, consensus input and web checks are for the server only", () => {
    for (const f of ["find_cached_products(text, text, int)", "consensus_pool(text, numeric, text, text, text, text)"]) {
      expect(m9).toContain(`revoke execute on function public.${f} from public, anon, authenticated;`);
      expect(m9).toContain(`grant execute on function public.${f} to service_role;`);
    }
    expect(m9).toMatch(/alter table public\.resolver_web_checks enable row level security/);
    expect(m9).toMatch(/revoke all on table public\.resolver_web_checks from public, anon, authenticated/);
  });
  it("web checks keep a barcode, a date and yes/no: nothing from the search results", () => {
    const def = /create table if not exists public\.resolver_web_checks \(([\s\S]*?)\n\);/.exec(m9)?.[1] ?? "";
    expect(def.trim().split("\n").map((l) => l.trim().split(/\s+/)[0])).toEqual(["barcode", "checked_at", "found"]);
  });
  it("shared label text: clients never get contributor_id, and the database refuses contact details and image data itself", () => {
    for (const g of m9.matchAll(/grant (select|insert) \(([^)]*)\) on public\.contributions/g)) expect(g[2]).toBe("ingredients_text, allergen_statement, may_contain_statement");
    expect(m9.match(/!~\* '@\|https\?:\|www\\\.\|data:\|base64/g)).toHaveLength(3);
  });
  it("the rollback removes what 0009 added and keeps cached products, entries and versions", () => {
    for (const c of ["ingredients_text", "allergen_statement", "may_contain_statement", "search_text"]) expect(r9).toContain(`drop column if exists ${c}`);
    expect(r9.match(/drop table if exists public\.(\w+)/g)).toEqual(["drop table if exists public.resolver_web_checks"]);
  });
});
