// /api/catalogue/contribute and /api/admin/session through the REAL route chain (a stand-in Supabase client answers
// auth, limits and tables): sign-in required, identity refused with 400 and nothing written, daily cap, blocked
// accounts, insert AS the caller; admin token compared on the server, HttpOnly cookie, Origin checked.
import { beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
vi.spyOn(console, "error").mockImplementation(() => undefined);
const s = vi.hoisted(() => ({ user: true, minute: true, day: true, blocked: false, inserts: [] as unknown[], rpcs: [] as string[] }));
vi.mock("@supabase/supabase-js", () => ({
  createClient: () => {
    const chain = (table: string) => {
      const q: Record<string, unknown> = {};
      for (const k of ["select", "eq", "limit", "order", "in", "gte"]) q[k] = () => q;
      q.insert = (row: unknown) => (s.inserts.push({ table, row }), q);
      q.maybeSingle = async () => ({ data: table === "households" ? { id: "h1" } : table === "contributors" ? { blocked_at: s.blocked ? "2026-12-01" : null } : null, error: null });
      q.single = async () => ({ data: { id: "k1" }, error: null });
      return q;
    };
    return {
      auth: { getUser: async () => (s.user ? { data: { user: { id: "u1" } }, error: null } : { data: { user: null }, error: { message: "bad" } }) },
      from: chain,
      rpc: async (name: string, a: { p_bucket?: string }) => {
        s.rpcs.push(`${name}:${a?.p_bucket ?? ""}`);
        if (name === "fn_hit") return { data: a.p_bucket === "catalogue_contribute_day" ? s.day : s.minute, error: null };
        if (name === "my_contributor") return { data: "c0000000-0000-4000-8000-000000000001", error: null };
        return { data: true, error: null };
      },
    };
  },
}));
process.env.NEXT_PUBLIC_SUPABASE_URL = "http://sb.local";
process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "anon";
delete process.env.SUPABASE_SERVICE_ROLE_KEY;
const contribute = (await import("@/app/api/catalogue/contribute/route")).POST;
const session = await import("@/app/api/admin/session/route");

const good = { barcode: "8901063011236", pack: "100 g", name: "Marie Gold", brand: "Britannia", variant: null, market: "INDIA", preparation: "as_sold", categoryTags: [], method: "label_photo", nutrients: [{ nutrientId: "total_sugars", value: "25", unit: "g", basis: "per_100g" }] };
const call = (body: unknown, auth = "Bearer t") => contribute(new Request("http://x/api/catalogue/contribute", { method: "POST", body: JSON.stringify(body), headers: { authorization: auth } }), {});

describe("/api/catalogue/contribute", () => {
  beforeEach(() => Object.assign(s, { user: true, minute: true, day: true, blocked: false, inserts: [], rpcs: [] }));
  it("needs a sign-in", async () => {
    expect((await call(good, "")).status).toBe(401);
    s.user = false;
    expect((await call(good)).status).toBe(401);
    expect(s.inserts).toEqual([]);
  });
  it("a missing or invalid identity part is refused with 400 and nothing is written", async () => {
    for (const bad of [{ ...good, barcode: "2000000000015" }, { ...good, pack: "" }, { ...good, nutrients: [] }, { ...good, extra: 1 }]) {
      const r = await call(bad);
      expect(r.status, JSON.stringify(bad)).toBe(400);
    }
    expect(s.inserts).toEqual([]);
  });
  it("per-minute and daily (20) limits", async () => {
    s.day = false;
    expect((await call(good)).status).toBe(429);
    s.day = true;
    s.minute = false;
    expect((await call(good)).status).toBe(429);
    expect(s.rpcs).toContain("fn_hit:catalogue_contribute_day");
    expect(s.inserts).toEqual([]);
  });
  it("a blocked account cannot contribute", async () => {
    s.blocked = true;
    expect((await call(good)).status).toBe(403);
    expect(s.inserts).toEqual([]);
  });
  it("inserts the canonical identity as the caller, without status (the default 'unconfirmed')", async () => {
    const r = await call(good);
    expect(r.status).toBe(201);
    const ins = s.inserts.find((i) => (i as { table: string }).table === "contributions") as { row: Record<string, unknown> };
    expect(ins.row).toMatchObject({ barcode: "08901063011236", pack_qty: "100", pack_unit: "g", variant_key: "", market: "INDIA" });
    expect(Object.keys(ins.row)).not.toContain("status");
    expect(Object.keys(ins.row).filter((k) => /_text|_statement/.test(k))).toEqual([]); // columns of 0009 only when there is text
  });
  it("stores label text when sent, and refuses a photo or an identifier with nothing written", async () => {
    expect((await call({ ...good, ingredientsText: "Wheat flour, sugar", allergenStatement: "Contains wheat" })).status).toBe(201);
    expect((s.inserts[0] as { row: object }).row).toMatchObject({ ingredients_text: "Wheat flour, sugar", allergen_statement: "Contains wheat" });
    s.inserts = [];
    for (const bad of [{ photo: "data:image/jpeg;base64,AAAA" }, { userId: "u1" }, { ingredientsText: "mail me@example.org" }]) expect((await call({ ...good, ...bad })).status).toBe(400);
    expect(s.inserts).toEqual([]);
  });
});

describe("/api/admin/session", () => {
  const TOKEN = "admin-token-for-tests-0123456789";
  const post = (body: unknown, headers: Record<string, string> = {}) => session.POST(new Request("http://x/api/admin/session", { method: "POST", body: JSON.stringify(body), headers: { "x-forwarded-for": `10.2.${Math.floor(Math.random() * 250)}.1`, ...headers } }));
  beforeEach(() => {
    process.env.ADMIN_TOKEN = TOKEN;
  });
  it("not configured → 503; wrong token → 401 with no cookie", async () => {
    delete process.env.ADMIN_TOKEN;
    expect((await post({ token: TOKEN })).status).toBe(503);
    process.env.ADMIN_TOKEN = TOKEN;
    const r = await post({ token: "wrong" });
    expect(r.status).toBe(401);
    expect(r.headers.get("set-cookie")).toBeNull();
  });
  it("the right token sets an HttpOnly, Secure, SameSite=Strict cookie that does not contain the token", async () => {
    const r = await post({ token: TOKEN });
    expect(r.status).toBe(200);
    const c = r.headers.get("set-cookie") ?? "";
    expect(c).toMatch(/^rahasya_admin=\d{13}\.[0-9a-f]{64}; HttpOnly; Secure; SameSite=Strict; Path=\/; Max-Age=28800$/);
    expect(c).not.toContain(TOKEN);
  });
  it("a cross-site Origin is refused", async () => {
    expect((await post({ token: TOKEN }, { origin: "https://evil.example" })).status).toBe(403);
  });
});
