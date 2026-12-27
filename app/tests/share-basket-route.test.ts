// /api/share/:token/basket (the data behind the /share/:token page).
// Supabase is mocked: the route's own checks are under test. The stored card has the shape links made before Phase 1 have.
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
let rows: unknown[] = [];
vi.mock("@supabase/supabase-js", () => ({
  createClient: () => ({
    auth: { getUser: async (tok: string) => (tok === "good-jwt" ? { data: { user: { id: "user-1" } }, error: null } : { data: { user: null }, error: { message: "bad" } }) },
    rpc: async () => ({ data: true, error: null }),
    from: (table: string) => {
      const chain: Record<string, unknown> = {};
      for (const m of ["eq", "is", "select"]) chain[m] = () => chain;
      chain.maybeSingle = () => Promise.resolve(table === "households" ? { data: { id: "hh-1" }, error: null } : { data: rows[0] ?? null, error: null });
      chain.then = (res: (v: unknown) => unknown) => Promise.resolve({ data: [], error: null }).then(res);
      return chain;
    },
  }),
}));
process.env.NEXT_PUBLIC_SUPABASE_URL = "https://example.invalid";
process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "anon";
process.env.SUPABASE_SERVICE_ROLE_KEY = "service";

const { GET: read } = await import("@/app/api/share/[token]/basket/route");
const { newToken, hashToken } = await import("@/lib/shareTokens");

const card = {
  store: "Demo",
  facts: [{ id: "f1", kind: "item_amount", item: "Frooti", nutrientId: "total_sugars", value: "30", unit: "g", display: "30 g", qty: 1 }],
  basket: [{ name: "Frooti", qty: 1, cat: "Beverage", ref: null, code: null, ing: null, amounts: { energy: null, protein: null, total_sugars: "30", added_sugars: null, saturated_fat: null, trans_fat: null, sodium: null, fibre: null } }],
};
const get = (token: string) => read(new Request(`http://localhost/api/share/${token}/basket`), { params: Promise.resolve({ token }) });

describe("GET /api/share/:token/basket", () => {
  beforeEach(() => void (rows = []));
  it("malformed and unknown tokens are 404", async () => {
    expect((await get("nope")).status).toBe(404);
    expect((await get(newToken())).status).toBe(404);
  });
  it("a live link returns the card (with basket) and swaps; an expired one is 404", async () => {
    const token = newToken();
    rows = [{ payload: card, expires_at: new Date(Date.now() + 86_400_000).toISOString(), revoked_at: null, token_hash: hashToken(token) }];
    const res = await get(token);
    expect(res.status).toBe(200);
    const body = (await res.json()) as { card: typeof card; swaps: unknown[] };
    expect(body.card.basket).toHaveLength(1);
    expect(body.swaps).toEqual([]);
    rows = [{ payload: card, expires_at: new Date(Date.now() - 1000).toISOString(), revoked_at: null }];
    expect((await get(token)).status).toBe(404);
  });
});
