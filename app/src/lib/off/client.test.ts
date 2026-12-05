import { describe, expect, it, vi } from "vitest";
import { configured, dedupe, lru, memoryBudget, OFF_BUDGET_PER_MIN, OFF_MESSAGE, offGet, userAgent, type OffDeps } from "./client";
import en from "@/messages/en.json";

const cfg = { baseUrl: "https://world.openfoodfacts.net", contactEmail: "team@example.org", appVersion: "0.1.0" };
const res = (status: number, body: unknown = {}) => new Response(JSON.stringify(body), { status });

function deps(responses: (Response | Error)[], allow = true): OffDeps & { calls: string[]; sleeps: number[] } {
  const calls: string[] = [];
  const sleeps: number[] = [];
  let i = 0;
  return {
    calls,
    sleeps,
    fetch: vi.fn(async (url: string | URL | Request) => {
      calls.push(String(url));
      const r = responses[Math.min(i++, responses.length - 1)];
      if (r instanceof Error) throw r;
      return r;
    }) as unknown as typeof fetch,
    sleep: async (ms) => void sleeps.push(ms),
    now: () => new Date("2026-12-05T10:00:00Z"),
    allow: async () => allow,
    random: () => 0,
  };
}

describe("OFF client — configuration and identification", () => {
  it("User-Agent follows the documented AppName/Version (ContactEmail) format", () => {
    expect(userAgent(cfg)).toBe("RAHASYA/0.1.0 (team@example.org)");
  });
  it("without a valid contact email nothing is requested", async () => {
    const d = deps([res(200)]);
    expect(configured({ ...cfg, contactEmail: "" })).toBe(false);
    expect(await offGet({ ...cfg, contactEmail: "" }, "/api/v3.6/product/1", "product", d)).toEqual({ kind: "not_configured" });
    expect(d.calls).toHaveLength(0);
  });
  it("sends the UA and staging basic auth only to the .net staging host", async () => {
    const d = deps([res(200, { ok: 1 })]);
    await offGet(cfg, "/api/v3.6/product/1", "product", d);
    const init = (d.fetch as unknown as ReturnType<typeof vi.fn>).mock.calls[0][1] as RequestInit;
    const h = new Headers(init.headers);
    expect(h.get("User-Agent")).toBe("RAHASYA/0.1.0 (team@example.org)");
    expect(h.get("Authorization")).toBe(`Basic ${btoa("off:off")}`);
    const d2 = deps([res(200, {})]);
    await offGet({ ...cfg, baseUrl: "https://world.openfoodfacts.org" }, "/x", "product", d2);
    const h2 = new Headers(((d2.fetch as unknown as ReturnType<typeof vi.fn>).mock.calls[0][1] as RequestInit).headers);
    expect(h2.get("Authorization")).toBeNull();
  });
});

describe("OFF client — status handling", () => {
  it("200 → ok with the real retrieval time", async () => {
    const r = await offGet(cfg, "/p", "product", deps([res(200, { a: 1 })]));
    expect(r).toEqual({ kind: "ok", status: 200, body: { a: 1 }, retrievedAt: "2026-12-05T10:00:00.000Z" });
  });
  it("429 → rate_limited, never retried", async () => {
    const d = deps([res(429)]);
    expect(await offGet(cfg, "/p", "product", d)).toEqual({ kind: "rate_limited" });
    expect(d.calls).toHaveLength(1);
  });
  it("503 → service_unavailable (global outage, not the user's limit), never retried", async () => {
    const d = deps([res(503)]);
    expect(await offGet(cfg, "/p", "product", d)).toEqual({ kind: "service_unavailable" });
    expect(d.calls).toHaveLength(1);
  });
  it("404 → not_found", async () => {
    expect(await offGet(cfg, "/p", "product", deps([res(404)]))).toEqual({ kind: "not_found" });
  });
  it("500 retried with bounded exponential backoff, then unavailable", async () => {
    const d = deps([res(500), res(502), res(500), res(200)]);
    expect(await offGet(cfg, "/p", "product", d)).toEqual({ kind: "unavailable" });
    expect(d.calls).toHaveLength(3); // 1 + maxRetries(2)
    expect(d.sleeps).toEqual([400, 800]);
  });
  it("network error then success recovers", async () => {
    const d = deps([new Error("net"), res(200, { ok: true })]);
    expect((await offGet(cfg, "/p", "product", d)).kind).toBe("ok");
  });
  it("unparseable body → unavailable (never a successful check)", async () => {
    const d = deps([new Response("<html>", { status: 200 })]);
    expect(await offGet(cfg, "/p", "product", d)).toEqual({ kind: "unavailable" });
  });
  it("exhausted app-wide budget → rate_limited with no request", async () => {
    const d = deps([res(200)], false);
    expect(await offGet(cfg, "/p", "product", d)).toEqual({ kind: "rate_limited" });
    expect(d.calls).toHaveLength(0);
  });
  it("429 and 503 have different user-facing messages", () => {
    const m = en as unknown as { lookup: Record<string, string> };
    const k = (key: string) => m.lookup[key.split(".")[1]];
    expect(k(OFF_MESSAGE.rate_limited)).toMatch(/too many/i);
    expect(k(OFF_MESSAGE.service_unavailable)).toMatch(/Open Food Facts is temporarily unavailable/);
    expect(k(OFF_MESSAGE.service_unavailable)).not.toMatch(/too many/i);
  });
});

describe("OFF client — throttle, dedup, cache", () => {
  it("memory budget stays under the documented per-IP limits (15 product / 10 search per min)", () => {
    expect(OFF_BUDGET_PER_MIN.product).toBeLessThan(15);
    expect(OFF_BUDGET_PER_MIN.search).toBeLessThan(10);
    let t = 0;
    const allow = memoryBudget(() => t);
    const granted = Array.from({ length: 20 }, () => allow("product")).filter(Boolean).length;
    expect(granted).toBe(OFF_BUDGET_PER_MIN.product);
    t = 60_001;
    expect(allow("product")).toBe(true);
  });
  it("concurrent lookups for one key share one request", async () => {
    const run = vi.fn(async () => "x");
    const d = dedupe<string>();
    const [a, b] = await Promise.all([d("890", run), d("890", run)]);
    expect([a, b]).toEqual(["x", "x"]);
    expect(run).toHaveBeenCalledTimes(1);
  });
  it("LRU expires entries", () => {
    const c = lru<number>(2);
    c.set("a", 1, 1000, 0);
    expect(c.get("a", 500)).toBe(1);
    expect(c.get("a", 1500)).toBeUndefined();
    c.set("a", 1, 1e6, 0);
    c.set("b", 2, 1e6, 0);
    c.set("c", 3, 1e6, 0);
    expect(c.get("a", 1)).toBeUndefined();
  });
});
