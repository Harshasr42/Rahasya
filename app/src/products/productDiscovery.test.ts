import { describe, expect, it } from "vitest";
import type { ProductCandidate } from "@/contracts/candidate";
import { discoverByBarcode, type AdapterResult, type HasCandidates, type SourceAdapter, type SourceId } from "./productDiscovery";

type P = HasCandidates & { from: SourceId };
const BOOST = "8909106018327";
const UPCA = "036000291452";

const cand = (source: ProductCandidate["source"], barcode: string, o: Partial<ProductCandidate> = {}): ProductCandidate => ({
  source, sourceId: barcode, sourceUrl: null, retrievedAt: null, barcode, brand: "Horlicks", name: "Boost", variant: null, packQty: "500", packUnit: "g", packCount: null, packText: "500g",
  manufacturer: null, market: "INDIA", countriesTags: ["en:india"], categoryTags: [], imageUrl: null, isSample: false, evidence: source === "rahasya_catalogue" ? "curated" : "community", ...o,
});
type Spec = AdapterResult<P>["kind"] | "throw" | "hang" | { found: ProductCandidate[] };
/** A fake source: answers per code from a table; anything else is "not_found". */
function src(id: SourceId, priority: number, table: Record<string, Spec>, accepts: "gtin" | "store_internal" = "gtin"): SourceAdapter<P> & { calls: string[] } {
  const calls: string[] = [];
  const csrc = id === "open_food_facts" ? "open_food_facts" : "rahasya_catalogue";
  return {
    id,
    priority,
    accepts,
    calls,
    async lookup(code, signal) {
      calls.push(code);
      const k = table[code] ?? "not_found";
      if (k === "throw") throw new Error("boom");
      if (k === "hang") return new Promise((_, rej) => signal.addEventListener("abort", () => rej(new Error("aborted"))));
      if (k === "found" || typeof k === "object") {
        const candidates = typeof k === "object" ? k.found : [cand(csrc, code)];
        return { kind: "found", payload: { from: id, candidates, nutrition: "available" }, sourceRef: `ref:${id}`, retrievedAt: "2026-12-06T00:00:00.000Z", cached: false };
      }
      return { kind: k } as AdapterResult<P>;
    },
  };
}
type D = Awaited<ReturnType<typeof discoverByBarcode<P>>>;
const found = (d: D) => {
  if (d.kind !== "found") throw new Error(`expected found, got ${d.kind}`);
  return d;
};

describe("product discovery — search every source, never give up after one", () => {
  it("found in Open Food Facts → exact, with provider outcomes", async () => {
    const d = found(await discoverByBarcode(BOOST, [src("rahasya_catalogue", 0, {}), src("open_food_facts", 1, { [BOOST]: "found" })]));
    expect(d.verdict).toBe("exact");
    expect(d.entries.map((e) => [e.source, e.matchedCode])).toEqual([["open_food_facts", BOOST]]);
    expect(d.providers.map((p) => [p.source, p.status])).toEqual([["rahasya_catalogue", "no_match"], ["open_food_facts", "match"]]);
    expect(d.canonicalCode).toBe("08909106018327");
  });
  it("absent from the first database, found in another", async () => {
    const d = found(await discoverByBarcode(BOOST, [src("rahasya_catalogue", 0, {}), src("open_food_facts", 1, { [BOOST]: "found" })]));
    expect(d.entries[0].source).toBe("open_food_facts");
  });
  it("catalogue outranks community data; both agree → one group, entries kept separate (never merged)", async () => {
    const d = found(await discoverByBarcode(BOOST, [src("open_food_facts", 1, { [BOOST]: "found" }), src("rahasya_catalogue", 0, { [BOOST]: "found" })]));
    expect(d.entries.map((e) => e.source)).toEqual(["rahasya_catalogue", "open_food_facts"]);
    expect(d.verdict).toBe("exact");
    expect(d.groups).toHaveLength(1);
    expect(d.groups[0].members).toEqual([0, 1]);
  });
  it("two sources that disagree on the brand → ambiguous (the user must choose)", async () => {
    const d = found(
      await discoverByBarcode(BOOST, [
        src("rahasya_catalogue", 0, { [BOOST]: { found: [cand("rahasya_catalogue", BOOST)] } }),
        src("open_food_facts", 1, { [BOOST]: { found: [cand("open_food_facts", BOOST, { brand: "Sunfeast" })] } }),
      ]),
    );
    expect(d.verdict).toBe("ambiguous");
    expect(d.groups).toHaveLength(2);
  });
  it("one source with two catalogue rows (different pack) → ambiguous", async () => {
    const d = found(await discoverByBarcode(BOOST, [src("rahasya_catalogue", 0, { [BOOST]: { found: [cand("rahasya_catalogue", BOOST), cand("rahasya_catalogue", BOOST, { sourceId: "b", packQty: "1000" })] } })]));
    expect(d.verdict).toBe("ambiguous");
    expect(d.providers[0].status).toBe("multiple");
  });
  it("a barcode-only record is NOT an exact identity", async () => {
    const d = found(await discoverByBarcode(BOOST, [src("open_food_facts", 1, { [BOOST]: { found: [cand("open_food_facts", BOOST, { brand: null, name: null })] } })]));
    expect(d.verdict).toBe("insufficient");
  });
  it("a record sold only in another market is different_market", async () => {
    const other = cand("open_food_facts", BOOST, { market: "OTHER", countriesTags: ["en:france"] });
    const d = found(await discoverByBarcode(BOOST, [src("open_food_facts", 1, { [BOOST]: { found: [other] } })], { evidence: { expectedMarket: "INDIA" } }));
    expect(d.verdict).toBe("different_market");
  });
  it("a record carrying a DIFFERENT code than scanned is dropped, and counts as no match", async () => {
    const d = await discoverByBarcode(BOOST, [src("open_food_facts", 1, { [BOOST]: { found: [cand("open_food_facts", "8909106018334")] } })]);
    expect(d.kind).toBe("none");
  });
  it("alternate representation of the SAME GTIN (UPC-A stored as EAN-13) is found and exact", async () => {
    const off = src("open_food_facts", 1, { ["0" + UPCA]: { found: [cand("open_food_facts", "0" + UPCA)] } });
    const d = found(await discoverByBarcode(UPCA, [off]));
    expect(d.entries[0].matchedCode).toBe("0" + UPCA);
    expect(d.verdict).toBe("exact");
    expect(off.calls[0]).toBe(UPCA); // the scanned code is always tried first
  });
  it("alternates are bounded", async () => {
    const off = src("open_food_facts", 1, {});
    await discoverByBarcode(UPCA, [off], { maxAlternates: 1 });
    expect(off.calls.length).toBeLessThanOrEqual(2);
  });
  it("absent from every source → none (recovery flow), with each attempt recorded", async () => {
    const d = await discoverByBarcode(BOOST, [src("rahasya_catalogue", 0, {}), src("open_food_facts", 1, {})]);
    expect(d.kind).toBe("none");
    if (d.kind === "none") {
      expect(d.attempts.filter((a) => a.status === "not_found").length).toBeGreaterThanOrEqual(2);
      expect(d.providers.every((p) => p.status === "no_match")).toBe(true);
    }
  });
  it("one source down does not stop the others — and the result says it may be incomplete", async () => {
    const d = found(await discoverByBarcode(BOOST, [src("rahasya_catalogue", 0, { [BOOST]: "unavailable" }), src("open_food_facts", 1, { [BOOST]: "found" })]));
    expect(d.verdict).toBe("exact");
    expect(d.incomplete).toEqual(["rahasya_catalogue"]);
    expect(d.providers.find((p) => p.source === "rahasya_catalogue")?.status).toBe("unavailable");
  });
  it("a failed source + nothing found → unavailable (retry), never 'not found'", async () => {
    const d = await discoverByBarcode(BOOST, [src("rahasya_catalogue", 0, {}), src("open_food_facts", 1, { [BOOST]: "throw" })]);
    expect(d.kind).toBe("unavailable");
  });
  it("all providers unavailable → unavailable; rate limiting is reported as such", async () => {
    expect((await discoverByBarcode(BOOST, [src("rahasya_catalogue", 0, { [BOOST]: "unavailable" }), src("open_food_facts", 1, { [BOOST]: "unavailable" })])).kind).toBe("unavailable");
    const d = await discoverByBarcode(BOOST, [src("open_food_facts", 1, { [BOOST]: "rate_limited" })]);
    expect(d.kind === "unavailable" && d.rateLimited).toBe(true);
  });
  it("a failing source is not asked again for alternates (spares its rate limit)", async () => {
    const off = src("open_food_facts", 1, { [UPCA]: "rate_limited" });
    await discoverByBarcode(UPCA, [off]);
    expect(off.calls).toEqual([UPCA]);
  });
  it("a timed-out source is recorded as timeout and the result is retryable", async () => {
    const d = await discoverByBarcode(BOOST, [src("open_food_facts", 1, { [BOOST]: "hang" })], { timeoutMs: 30 });
    expect(d.kind).toBe("unavailable");
    expect(d.kind === "unavailable" && d.providers[0].status).toBe("timeout");
  });
  it("only one provider available (the other not configured) still answers; none is allowed", async () => {
    expect((await discoverByBarcode(BOOST, [src("rahasya_catalogue", 0, { [BOOST]: "not_configured" }), src("open_food_facts", 1, {})])).kind).toBe("none");
    const d = found(await discoverByBarcode(BOOST, [src("rahasya_catalogue", 0, { [BOOST]: "not_configured" }), src("open_food_facts", 1, { [BOOST]: "found" })]));
    expect(d.providers[0].status).toBe("not_configured");
  });
  it("every provider not configured → unavailable, never a 'none'", async () => {
    expect((await discoverByBarcode(BOOST, [src("rahasya_catalogue", 0, { [BOOST]: "not_configured" })])).kind).toBe("unavailable");
  });
  it("the caller's abort stops the discovery: cancelled, nothing else reported", async () => {
    const ctrl = new AbortController();
    const p = discoverByBarcode(BOOST, [src("open_food_facts", 1, { [BOOST]: "hang" })], { timeoutMs: 5000, signal: ctrl.signal });
    setTimeout(() => ctrl.abort(), 10);
    expect((await p).kind).toBe("cancelled");
    const pre = new AbortController();
    pre.abort();
    const off = src("open_food_facts", 1, { [BOOST]: "found" });
    expect((await discoverByBarcode(BOOST, [off], { signal: pre.signal })).kind).toBe("cancelled");
    expect(off.calls).toHaveLength(0);
  });
  it("an incorrect barcode is caught before any source is asked", async () => {
    const off = src("open_food_facts", 1, {});
    expect(await discoverByBarcode("8909106018328", [off])).toEqual({ kind: "bad_barcode", scannedCode: "8909106018328", reason: "bad_check_digit" });
    expect(off.calls).toHaveLength(0);
  });
  it("S3: a store-internal code is accepted and sent only to the store master", async () => {
    const off = src("open_food_facts", 1, {});
    const store = src("store_master", 0, { "2012345000009": { found: [cand("rahasya_catalogue", "2012345000009")] } }, "store_internal");
    const d = found(await discoverByBarcode("2012345000009", [off, store]));
    expect(d.entries[0].source).toBe("store_master");
    expect(d.canonicalCode).toBeNull();
    expect(off.calls).toHaveLength(0);
  });
  it("S3: a store-internal code with no store master goes to recovery (not an error)", async () => {
    expect((await discoverByBarcode("2012345000009", [src("open_food_facts", 1, {})])).kind).toBe("none");
  });
});
