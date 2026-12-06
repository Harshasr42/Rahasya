// S4 for the share-link routes: no token / forged token refused; revocation only for the link's owner; malformed
// or unknown links read as 404. Supabase is mocked: the routes' own checks are what is under test.
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
const calls: { table: string; op: string; filters: [string, unknown][]; row?: unknown }[] = [];
let rows: unknown[] = [];
function query(table: string, op: string, row?: unknown) {
  const q = { table, op, filters: [] as [string, unknown][], row };
  calls.push(q);
  const chain: Record<string, unknown> = {};
  const done = () => Promise.resolve({ data: op === "insert" ? null : rows, error: null });
  for (const m of ["eq", "is"]) chain[m] = (k: string, v: unknown) => (q.filters.push([k, v]), chain);
  chain.select = () => chain;
  chain.maybeSingle = () => Promise.resolve({ data: rows[0] ?? null, error: null });
  chain.then = (res: (v: unknown) => unknown, rej: (e: unknown) => unknown) => done().then(res, rej);
  return chain;
}
vi.mock("@supabase/supabase-js", () => ({
  createClient: (_url: string, key: string, opts?: { global?: { headers?: { Authorization?: string } } }) => ({
    auth: {
      getUser: async (tok: string) => (tok === "good-jwt" ? { data: { user: { id: "user-1" } }, error: null } : { data: { user: null }, error: { message: "invalid JWT" } }),
    },
    rpc: async () => ({ data: true, error: null }),
    from: (table: string) => ({
      select: () => (table === "households" ? { eq: () => ({ maybeSingle: async () => ({ data: { id: "hh-1" }, error: null }) }) } : (query(table, "select") as never)),
      insert: (row: unknown) => query(table, "insert", row),
      update: (row: unknown) => query(table, "update", row),
    }),
    _key: key,
    _auth: opts?.global?.headers?.Authorization,
  }),
}));

process.env.NEXT_PUBLIC_SUPABASE_URL = "https://example.invalid";
process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "anon";
process.env.SUPABASE_SERVICE_ROLE_KEY = "service";

const { POST: create } = await import("@/app/api/share/route");
const { POST: revoke } = await import("@/app/api/share/revoke/route");
const { GET: read } = await import("@/app/api/share/[token]/route");
const { newToken } = await import("@/lib/shareTokens");

const card = { store: "Demo", facts: [{ id: "f1", kind: "item_amount", item: "Boost", nutrientId: "total_sugars", value: "3.15", unit: "g", display: "3.2 g", qty: 1 }] };
const req = (url: string, body: unknown, auth?: string) =>
  new Request(`http://localhost${url}`, { method: "POST", headers: { "content-type": "application/json", ...(auth ? { authorization: `Bearer ${auth}` } : {}) }, body: JSON.stringify(body) });

describe("share link routes (S4)", () => {
  beforeEach(() => {
    calls.length = 0;
    rows = [];
  });
  it("create: no token → 401; forged token → 401; nothing written", async () => {
    expect((await create(req("/api/share", { card }), {})).status).toBe(401);
    expect((await create(req("/api/share", { card }, "forged.jwt.value"), {})).status).toBe(401);
    expect(calls.filter((c) => c.table === "share_links")).toEqual([]);
  });
  it("create: valid caller → stores only the hash, owned by the caller, with an expiry", async () => {
    const res = await create(req("/api/share", { card }, "good-jwt"), {});
    expect(res.status).toBe(201);
    const { path } = (await res.json()) as { path: string };
    const token = path.split("/").pop()!;
    const row = calls.find((c) => c.op === "insert")!.row as Record<string, string>;
    expect(row.owner_id).toBe("user-1");
    expect(row.token_hash).toMatch(/^[0-9a-f]{64}$/);
    expect(JSON.stringify(row)).not.toContain(token);
    expect(new Date(row.expires_at).getTime()).toBeGreaterThan(Date.now());
  });
  it("create: extra fields (e.g. a phone) are refused by validation", async () => {
    expect((await create(req("/api/share", { card, phone: "9876543210" }, "good-jwt"), {})).status).toBe(400);
  });
  it("revoke: only the caller's own link (owner filter), else 404; forged token → 401", async () => {
    const token = newToken();
    expect((await revoke(req("/api/share/revoke", { token }, "forged"), {})).status).toBe(401);
    rows = [];
    expect((await revoke(req("/api/share/revoke", { token }, "good-jwt"), {})).status).toBe(404); // someone else's link
    const upd = calls.find((c) => c.op === "update")!;
    expect(upd.filters).toContainEqual(["owner_id", "user-1"]);
    rows = [{ token_hash: "x" }];
    expect((await revoke(req("/api/share/revoke", { token }, "good-jwt"), {})).status).toBe(200);
  });
  it("read: malformed, unknown, expired and revoked all → 404", async () => {
    const ctx = (token: string) => ({ params: Promise.resolve({ token }) });
    const get = (t: string) => read(new Request(`http://localhost/api/share/${t}`), ctx(t));
    expect((await get("../../etc")).status).toBe(404);
    rows = [];
    expect((await get(newToken())).status).toBe(404);
    rows = [{ payload: card, expires_at: "2020-01-01T00:00:00Z", revoked_at: null }];
    expect((await get(newToken())).status).toBe(404);
    rows = [{ payload: card, expires_at: "2999-01-01T00:00:00Z", revoked_at: "2026-12-01T00:00:00Z" }];
    expect((await get(newToken())).status).toBe(404);
  });
});
