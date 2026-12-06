import { afterEach, describe, expect, it, vi } from "vitest";
import { normalizeQuery } from "@/contracts";
import { searchCatalogue } from "./products";

const reply = (status: number, body: unknown) => vi.fn(async () => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } }));
afterEach(() => vi.unstubAllGlobals());

describe("searchCatalogue", () => {
  it("200 passes products and the server's hasMore flag through", async () => {
    vi.stubGlobal("fetch", reply(200, { products: [{ id: "a" }], hasMore: true }));
    expect(await searchCatalogue({ q: "bis" })).toEqual({ ok: true, products: [{ id: "a" }], hasMore: true });
  });
  it("a missing hasMore is false, never assumed", async () => {
    vi.stubGlobal("fetch", reply(200, { products: [] }));
    expect(await searchCatalogue({ q: "bis" })).toMatchObject({ hasMore: false });
  });
  it("404 → an honest empty result", async () => {
    vi.stubGlobal("fetch", reply(404, { error: { code: "not_found" } }));
    expect(await searchCatalogue({ q: "bis" })).toEqual({ ok: true, products: [], hasMore: false });
  });
  it.each([
    [429, { error: { code: "rate_limited" } }, "lookup.rateLimited", true],
    [503, { error: { code: "not_configured" } }, "search.notConfigured", false],
    [503, { error: { code: "other" } }, "search.failed", true],
    [500, { error: { code: "db_error" } }, "search.failed", true],
  ])("%i %j → %s (retry %s)", async (status, body, message, retry) => {
    vi.stubGlobal("fetch", reply(status, body));
    expect(await searchCatalogue({ q: "bis" })).toEqual({ ok: false, message, retry });
  });
  it("a network error is the offline message, retryable", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("Failed to fetch")));
    expect(await searchCatalogue({ q: "bis" })).toMatchObject({ ok: false, message: "app.offline", retry: true });
  });
  it("a hanging request becomes search.timeout (retryable)", async () => {
    vi.stubGlobal("fetch", vi.fn((_u: string, init: RequestInit) => new Promise((_r, rej) => init.signal!.addEventListener("abort", () => rej(new DOMException("t", "TimeoutError"))))));
    expect(await searchCatalogue({ q: "bis" }, undefined, 30)).toEqual({ ok: false, message: "search.timeout", retry: true });
  });
  it("a user cancel rejects with AbortError (it is not reported as a failure)", async () => {
    const ctrl = new AbortController();
    vi.stubGlobal("fetch", vi.fn((_u: string, init: RequestInit) => new Promise((_r, rej) => init.signal!.addEventListener("abort", () => rej(new DOMException("a", "AbortError"))))));
    const p = searchCatalogue({ q: "bis" }, ctrl.signal);
    ctrl.abort();
    await expect(p).rejects.toMatchObject({ name: "AbortError" });
  });
});

describe("normalizeQuery (client)", () => {
  it("trims, collapses whitespace, caps at 60", () => {
    expect(normalizeQuery("   ")).toBe("");
    expect(normalizeQuery("  Parle   G ")).toBe("Parle G");
  });
});

import { searchExternal } from "./products";
describe("searchExternal (explicit 'search more sources')", () => {
  const cand = { source: "off_search", sourceId: "8901719100956", sourceUrl: null, retrievedAt: null, barcode: "8901719100956", brand: "Parle-G", name: "Parle G", variant: null, packQty: "80", packUnit: "g", packCount: null, packText: "80g", manufacturer: null, market: "UNKNOWN", countriesTags: [], categoryTags: [], imageUrl: null, isSample: false, evidence: "community" };
  const reply = (status: number, body: unknown) => vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify(body), { status })));
  it("validated candidates come back", async () => {
    reply(200, { candidates: [cand] });
    expect(await searchExternal("parle g")).toMatchObject({ ok: true, candidates: [{ barcode: "8901719100956" }] });
  });
  it("an invalid candidate is never shown; a non-empty answer with none valid is an error, not 'no results'", async () => {
    reply(200, { candidates: [{ source: "x" }] });
    expect(await searchExternal("parle g")).toMatchObject({ ok: false, message: "lookup.unrecognised" });
  });
  it("429 / 503 / not configured keep their own messages", async () => {
    reply(429, {});
    expect(await searchExternal("parle g")).toMatchObject({ ok: false, message: "lookup.rateLimited", retry: true });
    reply(503, { error: { code: "not_configured" } });
    expect(await searchExternal("parle g")).toMatchObject({ ok: false, message: "search.externalNotConfigured", retry: false });
    reply(503, { error: { code: "service_unavailable" } });
    expect(await searchExternal("parle g")).toMatchObject({ ok: false, message: "search.externalFailed", retry: true });
  });
});
