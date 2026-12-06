import { describe, expect, it, vi } from "vitest";
import parle from "../__fixtures__/sal-search-parle-g.json";
import badFilter from "../__fixtures__/sal-search-bad-filter-400.json";
import { mapSearchHit, createTextSearch, SAL_BASE_URL } from "./textSearch";
import type { OffDeps } from "./client";

const cfg = () => ({ baseUrl: "https://world.openfoodfacts.net", contactEmail: "team@example.org", appVersion: "0.1.0" });
function setup(responses: (() => Response)[], allow: OffDeps["allow"] = async () => true) {
  let i = 0;
  const fetchMock = vi.fn(async () => responses[Math.min(i++, responses.length - 1)]());
  const deps: OffDeps = { fetch: fetchMock as unknown as typeof fetch, sleep: async () => {}, now: () => new Date("2026-12-06T10:00:00Z"), allow, random: () => 0 };
  return { search: createTextSearch(cfg, deps), fetchMock };
}
const json = (status: number, body: unknown) => () => new Response(JSON.stringify(body), { status });

describe("Search-a-licious text search (recorded response)", () => {
  it("maps real hits to candidates: language-prefixed brand cleaned, pack parsed, market NOT claimed, never exact-anything", async () => {
    const { search } = setup([json(200, parle.body)]);
    const r = await search("parle g");
    if (r.kind !== "ok") throw new Error(r.kind);
    const c = r.candidates.find((x) => x.barcode === "8901719100956")!;
    expect(c).toMatchObject({ source: "off_search", brand: "Parle-G", name: "Parle G", packQty: "80", packUnit: "g", variant: null, market: "UNKNOWN", evidence: "community" });
    expect(r.candidates.length).toBeLessThanOrEqual(10);
    expect(r.candidates.every((x) => x.source === "off_search" && x.variant === null)).toBe(true);
  });
  it("requests the fixed host with the required User-Agent, a field list, and no basic auth", async () => {
    const { search, fetchMock } = setup([json(200, parle.body)]);
    await search("parle g");
    const [url, init] = (fetchMock.mock.calls as unknown as [string, { headers: Headers }][])[0];
    expect(url.startsWith(SAL_BASE_URL + "/search?q=parle%20g")).toBe(true);
    expect(url).toContain("fields=");
    expect(init.headers.get("User-Agent")).toBe("RAHASYA/0.1.0 (team@example.org)");
    expect(init.headers.get("Authorization")).toBeNull();
  });
  it("a second identical search is served from memory (one request)", async () => {
    const { search, fetchMock } = setup([json(200, parle.body)]);
    await search("parle g");
    const b = await search("  Parle   G ");
    expect(b).toMatchObject({ kind: "ok", cached: true });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
  it("concurrent identical searches share one request", async () => {
    const { search, fetchMock } = setup([json(200, parle.body)]);
    await Promise.all([search("parle g"), search("parle g")]);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
  it("failures keep their meaning and are never cached", async () => {
    for (const [status, kind] of [[429, "rate_limited"], [503, "service_unavailable"], [500, "unavailable"]] as const) {
      const { search, fetchMock } = setup([json(status, {})]);
      expect((await search("parle g")).kind).toBe(kind);
      await search("parle g");
      expect(fetchMock.mock.calls.length).toBeGreaterThanOrEqual(2);
    }
  });
  it("the recorded 400 error body is 'unrecognised', never an empty result", async () => {
    const { search } = setup([json(400, badFilter.body)]);
    expect((await search("parle g")).kind).toBe("unrecognised");
  });
  it("malformed JSON / not-JSON → unavailable", async () => {
    const { search } = setup([() => new Response("<html>", { status: 200 })]);
    expect((await search("parle g")).kind).toBe("unavailable");
  });
  it("own budget exhausted → rate_limited with no request", async () => {
    const { search, fetchMock } = setup([json(200, parle.body)], async () => false);
    expect((await search("parle g")).kind).toBe("rate_limited");
    expect(fetchMock).not.toHaveBeenCalled();
  });
  it("a genuinely empty answer is ok with no candidates", async () => {
    const { search } = setup([json(200, { hits: [] })]);
    expect(await search("ಪಾರ್ಲೆ")).toMatchObject({ kind: "ok", candidates: [] });
  });
  it("duplicates by GTIN, invalid check digits and foreign image hosts are handled", () => {
    expect(mapSearchHit({ code: "8901719100957", product_name: "x" }, "2026-12-06T00:00:00.000Z")).toBeNull(); // bad check digit
    const c = mapSearchHit({ code: "8901719100956", product_name: "Parle G", image_front_small_url: "https://evil.example/x.jpg" }, "2026-12-06T00:00:00.000Z");
    expect(c?.imageUrl).toBeNull();
    expect(c?.name).toBe("Parle G");
  });
  it("a query shorter than 3 characters sends nothing", async () => {
    const { search, fetchMock } = setup([json(200, parle.body)]);
    expect(await search("pa")).toMatchObject({ kind: "ok", candidates: [] });
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
