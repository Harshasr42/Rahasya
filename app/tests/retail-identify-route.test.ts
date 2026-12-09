// /api/retail/identify through the REAL route() chain (a stand-in Supabase client answers auth and the limiters):
// sign-in required, per-user and per-IP limits, a 40-line cap, and names only (a price or any other field is refused).
import { beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
vi.spyOn(console, "error").mockImplementation(() => undefined);
const s = vi.hoisted(() => ({ user: true, userHit: true, dayHit: true, ipHit: true, buckets: [] as string[], off: vi.fn(), cat: vi.fn() }));
vi.mock("@supabase/supabase-js", () => ({
  createClient: () => ({
    auth: { getUser: async () => (s.user ? { data: { user: { id: "u1" } }, error: null } : { data: { user: null }, error: { message: "bad" } }) },
    from: () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: { id: "h1" }, error: null }) }) }) }),
    rpc: async (name: string, a: { p_bucket: string }) => {
      s.buckets.push(`${name}:${a.p_bucket}`);
      const ok = name === "fn_hit_ip" ? s.ipHit : a.p_bucket === "retail_identify_day" ? s.dayHit : s.userHit;
      return { data: ok, error: null };
    },
  }),
}));
vi.mock("@/lib/off", () => ({ searchTextRetail: (...a: unknown[]) => s.off(...a) }));
vi.mock("@/products/catalogueSearch", () => ({ queryCatalogue: (...a: unknown[]) => s.cat(...a) }));
process.env.NEXT_PUBLIC_SUPABASE_URL = "http://sb.local";
process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "anon";
process.env.SUPABASE_SERVICE_ROLE_KEY = "svc";
const { POST } = await import("@/app/api/retail/identify/route");

const call = (body: unknown, auth = "Bearer t") =>
  POST(new Request("http://x/api/retail/identify", { method: "POST", body: JSON.stringify(body), headers: { authorization: auth, "x-forwarded-for": "10.0.0.1" } }), {});
const lines = (n: number) => ({ lines: Array.from({ length: n }, (_, i) => ({ name: `ITEM ${i}` })) });

describe("/api/retail/identify", () => {
  beforeEach(() => {
    Object.assign(s, { user: true, userHit: true, dayHit: true, ipHit: true, buckets: [] });
    s.off.mockReset().mockResolvedValue({ kind: "ok", candidates: [], retrievedAt: "t", cached: false });
    s.cat.mockReset().mockResolvedValue({ kind: "ok", ranked: [], truncated: false });
  });
  it("needs a sign-in: no lookup without one", async () => {
    expect((await call(lines(1), "")).status).toBe(401);
    s.user = false;
    expect((await call(lines(1))).status).toBe(401);
    expect(s.cat).not.toHaveBeenCalled();
  });
  it("per-user minute and day limits and the per-IP limit stop it before any lookup", async () => {
    s.userHit = false;
    expect((await call(lines(1))).status).toBe(429);
    s.userHit = true;
    s.ipHit = false;
    expect((await call(lines(1))).status).toBe(429);
    s.ipHit = true;
    s.dayHit = false;
    expect((await call(lines(1))).status).toBe(429);
    expect(s.cat).not.toHaveBeenCalled();
    expect(s.buckets).toEqual(expect.arrayContaining(["fn_hit:retail_identify", "fn_hit_ip:retail_identify_ip", "fn_hit:retail_identify_day"]));
  });
  it("accepts up to 40 lines; 41 is refused", async () => {
    expect((await call(lines(40))).status).toBe(200);
    expect((await call(lines(41))).status).toBe(400);
    expect((await call({ lines: [] })).status).toBe(400);
  });
  it("names only: prices, family data, unknown keys and over-long or tagged names are refused", async () => {
    for (const bad of [
      { lines: [{ name: "A B", unit_price: "35" }] },
      { lines: [{ name: "A B", amountPaise: 3500 }] },
      { lines: [{ name: "A B" }], memberId: "m1" },
      { lines: [{ name: "x".repeat(61) }] },
      { lines: [{ name: "<script>" }] },
    ])
      expect((await call(bad)).status, JSON.stringify(bad)).toBe(400);
    expect(s.cat).not.toHaveBeenCalled();
  });
  it("returns candidates per line, in order; a busy OFF is pending_retry, never unidentified", async () => {
    s.off.mockResolvedValue({ kind: "rate_limited" });
    const r = await call({ lines: [{ name: "SOME CHIPS" }, { name: "SOAP BAR", isFood: false }] });
    expect(r.status).toBe(200);
    expect(((await r.json()) as { results: { status: string }[] }).results.map((x) => x.status)).toEqual(["pending_retry", "not_food"]);
  });
});
