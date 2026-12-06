// /api/products/search: matching is deterministic and local; the database only narrows rows. The "more matches" signal
// is explicit (more ranked matches than the page, or the database itself returned its full narrowing limit).
import { describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
vi.spyOn(console, "error").mockImplementation(() => undefined); // limiter falls back to memory (no DB in tests)

type Row = { id: string; brand: string; name: string; variant: string; netQty: string; netUnit: "g" | "ml" };
let table: Row[] = [];
const patterns: string[] = [];
const limit = vi.fn(async (n: number) => {
  const pat = patterns[patterns.length - 1].replace(/^name\.ilike\.%/, "").replace(/%,brand.*$/, "").toLowerCase();
  const hit = table.filter((r) => [r.name, r.brand, r.variant].some((x) => x.toLowerCase().includes(pat)));
  return { data: hit.slice(0, n), error: null };
});
vi.mock("@/lib/server", async (orig) => ({
  ...(await orig<typeof import("@/lib/server")>()),
  anonClient: () => ({
    from: () => ({
      select: () => ({
        or: (p: string) => (patterns.push(p), { limit }),
        eq: () => ({ maybeSingle: async () => ({ data: null, error: null }) }),
      }),
    }),
  }),
}));
vi.mock("@/lib/catalogueRows", () => ({ CATALOGUE_SELECT: "*", rowToCatalogue: (r: Row) => r }));
const { GET } = await import("@/app/api/products/search/route");

const call = async (q: string) => {
  const r = await GET(new Request(`http://localhost/api/products/search?q=${encodeURIComponent(q)}`, { headers: { "x-forwarded-for": `10.1.0.${Math.floor(Math.random() * 250)}` } }), {});
  return { status: r.status, json: (await r.json()) as { products?: Row[]; hasMore?: boolean; barcode?: string; badBarcode?: string; needsName?: boolean; matches?: { pack: string | null; quality: string }[] } };
};
const many = (n: number): Row[] => Array.from({ length: n }, (_, i) => ({ id: `id-${String(i).padStart(3, "0")}`, brand: "Brit", name: "Biscuit", variant: `V${i}`, netQty: "100", netUnit: "g" }));

describe("search route", () => {
  it("exactly 30 matches → 30 products, hasMore false (no false 'more' claim)", async () => {
    table = many(30);
    const { json } = await call("biscuit");
    expect(json.products).toHaveLength(30);
    expect(json.hasMore).toBe(false);
  });
  it("31+ ranked matches → the first 30 and hasMore true", async () => {
    table = many(45);
    const { json } = await call("biscuit");
    expect(json.products).toHaveLength(30);
    expect(json.hasMore).toBe(true);
  });
  it("the database returning its full narrowing limit → hasMore true even if few rows match locally", async () => {
    table = [...many(250).map((r, i) => ({ ...r, name: i === 0 ? "Biscuit" : "Biscuitx" }))];
    const { json } = await call("biscuit");
    expect(json.hasMore).toBe(true);
  });
  it("a barcode-shaped query is NOT name-searched: the client is told the barcode", async () => {
    limit.mockClear();
    const { json } = await call("8901063139374");
    expect(json).toMatchObject({ barcode: "8901063139374", products: [] });
    expect(limit).not.toHaveBeenCalled();
  });
  it("digits that cannot be a barcode are reported, not searched", async () => {
    limit.mockClear();
    expect((await call("8901063139375")).json.badBarcode).toBe("bad_check_digit");
    expect(limit).not.toHaveBeenCalled();
  });
  it("a bare pack size asks for a name", async () => {
    expect((await call("200g")).json.needsName).toBe(true);
  });
  it("every word must match, locally: 'good monaco' finds nothing even though each word narrows rows", async () => {
    table = [
      { id: "1", brand: "Brit", name: "Good Day", variant: "Cashew", netQty: "100", netUnit: "g" },
      { id: "2", brand: "Parle", name: "Monaco", variant: "Salted", netQty: "100", netUnit: "g" },
    ];
    expect((await call("good monaco")).json.products).toEqual([]);
  });
  it("pack size in the query orders the same pack first and marks the others", async () => {
    table = [
      { id: "a", brand: "Parle", name: "Parle-G", variant: "Original", netQty: "100", netUnit: "g" },
      { id: "b", brand: "Parle", name: "Parle-G", variant: "Original", netQty: "200", netUnit: "g" },
    ];
    const { json } = await call("parle g 200g");
    expect(json.products?.map((p) => p.id)).toEqual(["b", "a"]);
    expect(json.matches?.map((m) => m.pack)).toEqual(["same", "different"]);
  });
  it("Kannada text reaches the database intact (marks are not stripped)", async () => {
    table = [{ id: "k", brand: "ಪಾರ್ಲೆ", name: "ಪಾರ್ಲೆ ಜಿ", variant: "ಮೂಲ", netQty: "200", netUnit: "g" }];
    const { json } = await call("ಪಾರ್ಲೆ");
    expect(json.products?.map((p) => p.id)).toEqual(["k"]);
    expect(patterns[patterns.length - 1]).toContain("ಪಾರ");
  });
  it("a too-short query is rejected, not searched", async () => {
    limit.mockClear();
    expect((await call("a")).status).toBe(400);
    expect(limit).not.toHaveBeenCalled();
  });
});
