import { beforeEach, describe, expect, it, vi } from "vitest";

const m = vi.hoisted(() => ({ verify: vi.fn(), allow: true }));
vi.mock("server-only", () => ({}));
vi.mock("@/trust/engine.server", () => ({ verify: m.verify }));
vi.mock("@/lib/server", async (orig) => {
  const real = await orig<typeof import("@/lib/server")>();
  return {
    ...real,
    publicRoute: (_b: string, _n: number, h: (r: Request) => Promise<Response>) => (r: Request) => (m.allow ? h(r) : Promise.resolve(real.fail(429, "rate_limited", "x"))),
  };
});
import { POST } from "./route";

const body = { barcode: null, name: "Oats", brand: null, variant: null, packText: null, current: { nutrients: [], ingredients: null, allergenTags: [], retrievedAt: null, lastModified: null, labelConfirmed: false }, confirmed: null };
const call = (b: unknown) => POST(new Request("http://x/api/products/verify", { method: "POST", body: typeof b === "string" ? b : JSON.stringify(b) }), {});

describe("/api/products/verify", () => {
  beforeEach(() => {
    m.allow = true;
    m.verify.mockReset().mockResolvedValue({ official: "none_supported" });
  });
  it("returns the report for a valid request, not cached", async () => {
    const r = await call(body);
    expect(r.status).toBe(200);
    expect(r.headers.get("cache-control")).toBe("no-store");
    expect(m.verify).toHaveBeenCalledOnce();
  });
  it("refuses bad input without asking any source", async () => {
    for (const bad of ["{", { ...body, current: undefined }, { ...body, name: "x".repeat(500) }]) expect((await call(bad)).status).toBe(400);
    expect(m.verify).not.toHaveBeenCalled();
  });
  it("is rate limited", async () => {
    m.allow = false;
    expect((await call(body)).status).toBe(429);
  });
});
