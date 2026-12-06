// /api/products/search: the "more matches" signal is explicit (it asks for PAGE+1 rows), never guessed from a full page.
import { describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
vi.spyOn(console, "error").mockImplementation(() => undefined); // limiter falls back to memory (no DB in tests)

let matching = 0;
const limit = vi.fn(async (n: number) => ({ data: Array.from({ length: Math.min(matching, n) }, (_, i) => ({ id: `id-${i}` })), error: null }));
vi.mock("@/lib/server", async (orig) => ({
  ...(await orig<typeof import("@/lib/server")>()),
  anonClient: () => ({ from: () => ({ select: () => ({ or: () => ({ limit }), eq: () => ({ maybeSingle: async () => ({ data: null, error: null }) }) }) }) }),
}));
vi.mock("@/lib/catalogueRows", () => ({ CATALOGUE_SELECT: "*", rowToCatalogue: (r: { id: string }) => ({ id: r.id }) }));
const { GET } = await import("@/app/api/products/search/route");

const call = async (q: string) => {
  const r = await GET(new Request(`http://localhost/api/products/search?q=${encodeURIComponent(q)}`, { headers: { "x-forwarded-for": `10.1.0.${Math.floor(Math.random() * 250)}` } }), {});
  return { status: r.status, json: (await r.json()) as { products?: { id: string }[]; hasMore?: boolean } };
};

describe("search route pagination signal", () => {
  it("exactly 30 matches → 30 products, hasMore false (no false 'more' claim)", async () => {
    matching = 30;
    const { json } = await call("biscuit");
    expect(json.products).toHaveLength(30);
    expect(json.hasMore).toBe(false);
    expect(limit).toHaveBeenLastCalledWith(31);
  });
  it("31+ matches → the first 30 and hasMore true", async () => {
    matching = 45;
    const { json } = await call("biscuit");
    expect(json.products).toHaveLength(30);
    expect(json.hasMore).toBe(true);
  });
  it("fewer than 30 → hasMore false", async () => {
    matching = 3;
    expect((await call("biscuit")).json).toMatchObject({ hasMore: false });
  });
  it("a too-short query is rejected, not searched", async () => {
    limit.mockClear();
    expect((await call("a")).status).toBe(400);
    expect(limit).not.toHaveBeenCalled();
  });
});
