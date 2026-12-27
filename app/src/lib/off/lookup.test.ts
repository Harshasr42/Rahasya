import { describe, expect, it, vi } from "vitest";
import found from "../__fixtures__/off-v3.6-product-found.json";
import notFound from "../__fixtures__/off-v3.6-product-not-found.json";
import { createBarcodeLookup, type LookupCache } from "./lookup";
import type { OffDeps } from "./client";

const cfg = () => ({ baseUrl: "https://world.openfoodfacts.net", contactEmail: "team@example.org", appVersion: "0.1.0" });

function setup(responses: (() => Response)[]) {
  const store = new Map<string, unknown>();
  const sets: string[] = [];
  const cache: LookupCache = {
    get: async (k) => store.get(k) as never,
    set: async (k, v) => {
      sets.push(`${k}:${v.kind}`);
      store.set(k, v);
    },
  };
  let i = 0;
  const fetchMock = vi.fn(async () => responses[Math.min(i++, responses.length - 1)]());
  const deps: OffDeps = { fetch: fetchMock as unknown as typeof fetch, sleep: async () => {}, now: () => new Date("2026-12-05T10:00:00Z"), allow: async () => true, random: () => 0 };
  return { lookup: createBarcodeLookup(cfg, deps, cache), fetchMock, sets };
}
const json = (status: number, body: unknown) => () => new Response(JSON.stringify(body), { status });

describe("barcode lookup orchestration", () => {
  it("real found fixture → ok, cached; second lookup served from cache without a request", async () => {
    const { lookup, fetchMock, sets } = setup([json(200, found.body)]);
    const a = await lookup("8901063139374");
    expect(a.kind).toBe("ok");
    expect(sets).toEqual(["8901063139374:ok"]);
    const b = await lookup("8901063139374");
    expect(b).toMatchObject({ kind: "ok", cached: true });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    // the cached record keeps its ORIGINAL retrieval time (never presented as freshly checked)
    if (b.kind === "ok") expect(b.data.product.retrievedAt).toBe("2026-12-05T10:00:00.000Z");
  });
  it("uses the v3.6 product endpoint with an explicit field list", async () => {
    const { lookup, fetchMock } = setup([json(200, found.body)]);
    await lookup("8901063139374");
    const url = String((fetchMock.mock.calls[0] as unknown[])[0]);
    expect(url).toContain("/api/v3.6/product/8901063139374?fields=");
    expect(url).toContain("nutrition");
  });
  it("real not-found fixture (HTTP 404) → not_found, cached", async () => {
    const { lookup, sets } = setup([json(404, notFound.body)]);
    expect(await lookup("8901234567890")).toEqual({ kind: "not_found" });
    expect(sets).toEqual(["8901234567890:not_found"]);
  });
  it("failures are never cached: 429, 503, 5xx", async () => {
    for (const [status, kind] of [
      [429, "rate_limited"],
      [503, "service_unavailable"],
      [500, "unavailable"],
    ] as const) {
      const { lookup, sets } = setup([json(status, {})]);
      expect((await lookup("8901063139374")).kind).toBe(kind);
      expect(sets).toEqual([]);
    }
  });
  it("unrecognised schema is rejected and not cached", async () => {
    const b = structuredClone(found.body) as { product: { schema_version: number } };
    b.product.schema_version = 999;
    const { lookup, sets } = setup([json(200, b)]);
    const r = await lookup("8901063139374");
    expect(r.kind).toBe("unrecognised_schema");
    // the product is still IDENTIFIED even though its nutrition cannot be read
    expect(r).toMatchObject({ identity: { source: "open_food_facts", barcode: "8901063139374", brand: "Britannia" } });
    expect(sets).toEqual([]);
  });
  it("OFF answering with a different code → code_mismatch, never cached", async () => {
    const b = structuredClone(found.body) as { product: { code: string } };
    b.product.code = "8901063139381";
    const { lookup, sets } = setup([json(200, b)]);
    expect(await lookup("8901063139374")).toEqual({ kind: "code_mismatch", returned: "8901063139381" });
    expect(sets).toEqual([]);
  });
  it("the same GTIN returned zero-padded is accepted", async () => {
    const b = structuredClone(found.body) as { product: { code: string } };
    b.product.code = "08901063139374";
    const { lookup } = setup([json(200, b)]);
    expect((await lookup("8901063139374")).kind).toBe("ok");
  });
  it("a 12-digit code uses the 13-digit cache key OFF stores it under", async () => {
    const b = structuredClone(found.body) as { product: { code: string } };
    b.product.code = "0012345678905";
    const { lookup, fetchMock, sets } = setup([json(200, b)]);
    expect((await lookup("012345678905")).kind).toBe("ok");
    expect(sets).toEqual(["0012345678905:ok"]);
    expect(await lookup("0012345678905")).toMatchObject({ kind: "ok", cached: true });
    expect(await lookup("012345678905")).toMatchObject({ kind: "ok", cached: true });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
  it("identity travels with the cached result", async () => {
    const { lookup } = setup([json(200, found.body)]);
    const a = await lookup("8901063139374");
    expect(a.kind === "ok" && a.identity?.name).toBe("BOURBON");
    expect(a.kind === "ok" && a.identity?.packQty).toBe("60");
  });
  it("concurrent lookups of one barcode make a single request", async () => {
    const { lookup, fetchMock } = setup([json(200, found.body)]);
    await Promise.all([lookup("8901063139374"), lookup("8901063139374"), lookup("8901063139374")]);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
  it("invalid barcode → not_found with no request", async () => {
    const { lookup, fetchMock } = setup([json(200, found.body)]);
    expect(await lookup("12ab")).toEqual({ kind: "not_found" });
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
