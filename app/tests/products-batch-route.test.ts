// /api/products/batch: limits, and "busy" is never reported as "none".
import { beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
const m = vi.hoisted(() => ({ discover: vi.fn(), allow: true }));
vi.mock("@/products/discover.server", () => ({ discover: m.discover }));
vi.mock("@/lib/server", async (orig) => {
  const real = await orig<typeof import("@/lib/server")>();
  return { ...real, publicRoute: (_b: string, _n: number, h: (r: Request) => Promise<Response>) => (r: Request) => (m.allow ? h(r) : Promise.resolve(real.fail(429, "rate_limited", "x"))) };
});
const { POST } = await import("@/app/api/products/batch/route");
const call = (b: unknown) => POST(new Request("http://x/api/products/batch", { method: "POST", body: JSON.stringify(b) }), {});
const codes = (n: number) => Array.from({ length: n }, (_, i) => String(8900000000000 + i));
const kinds = async (r: Response) => ((await r.json()) as { results: { k: string }[] }).results.map((x) => x.k);
const none = { kind: "none", verdict: "none", reasons: [], scannedCode: "x", canonicalCode: null, providers: [], attempts: [] };

describe("/api/products/batch", () => {
  beforeEach(() => {
    m.allow = true;
    m.discover.mockReset().mockResolvedValue(none);
  });
  it("takes 80 codes, refuses 81, none, and anything that is not a barcode or an extra field", async () => {
    expect(await kinds(await call({ codes: codes(80) }))).toHaveLength(80);
    m.discover.mockClear();
    for (const bad of [{ codes: codes(81) }, { codes: [] }, { codes: ["<script>"] }, { codes: codes(1), allergens: ["peanut"] }, {}, null]) expect((await call(bad)).status, JSON.stringify(bad)?.slice(0, 40)).toBe(400);
    expect(m.discover).not.toHaveBeenCalled();
  });
  it("looks a repeated code up once", async () => {
    expect(await kinds(await call({ codes: ["8901063139374", "8901063139374"] }))).toEqual(["none"]);
    expect(m.discover).toHaveBeenCalledOnce();
  });
  it("a limit, an outage or a crash is busy, never none; other items still answer", async () => {
    m.discover.mockResolvedValueOnce({ ...none, kind: "unavailable", rateLimited: true }).mockResolvedValueOnce({ ...none, kind: "unavailable", rateLimited: false }).mockRejectedValueOnce(new Error("x")).mockResolvedValueOnce({ kind: "bad_barcode", scannedCode: "x", reason: "bad_check_digit" });
    expect(await kinds(await call({ codes: codes(5) }))).toEqual(["busy", "busy", "busy", "bad", "none"]);
  });
  it("runs at most 4 at once and answers in time: what is unfinished is busy", async () => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    const timeout = vi.spyOn(AbortSignal, "timeout").mockImplementation((ms) => {
      const c = new AbortController();
      setTimeout(() => c.abort(), ms);
      return c.signal;
    });
    let now = 0;
    let most = 0;
    m.discover.mockImplementation((code: string, o: { signal: AbortSignal }) => {
      most = Math.max(most, ++now);
      return new Promise((res) => o.signal.addEventListener("abort", () => (now--, res({ kind: "cancelled", scannedCode: code }))));
    });
    const r = call({ codes: codes(10) });
    await vi.advanceTimersByTimeAsync(8000);
    expect(new Set(await kinds(await r))).toEqual(new Set(["busy"]));
    expect(most).toBe(4);
    timeout.mockRestore();
    vi.useRealTimers();
  });
  it("is rate limited", async () => {
    m.allow = false;
    expect((await call({ codes: codes(1) })).status).toBe(429);
  });
});
