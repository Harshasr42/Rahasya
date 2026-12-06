import { describe, expect, it } from "vitest";
import { discoverByBarcode, type AdapterResult, type SourceAdapter, type SourceId } from "./productDiscovery";

type P = { from: SourceId; code: string };
/** A fake source: answers per code from a table; anything else is "not_found". */
function src(id: SourceId, priority: number, table: Record<string, AdapterResult<P>["kind"] | "throw" | "hang">, accepts: "gtin" | "store_internal" = "gtin"): SourceAdapter<P> & { calls: string[] } {
  const calls: string[] = [];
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
      if (k === "found") return { kind: "found", payload: { from: id, code }, sourceRef: `ref:${id}`, retrievedAt: "2026-12-06T00:00:00Z", cached: false };
      return { kind: k } as AdapterResult<P>;
    },
  };
}
const BOOST = "8909106018327";
const UPCA = "036000291452";

describe("product discovery — search every source, never give up after one", () => {
  it("1. found in Open Food Facts", async () => {
    const d = await discoverByBarcode(BOOST, [src("rahasya_catalogue", 0, {}), src("open_food_facts", 1, { [BOOST]: "found" })]);
    expect(d.kind).toBe("found");
    if (d.kind === "found") expect([d.source, d.match, d.matchedCode]).toEqual(["open_food_facts", "exact_barcode", BOOST]);
  });
  it("2. absent from the first database, found in another", async () => {
    const d = await discoverByBarcode(BOOST, [src("open_food_facts", 1, {}), src("rahasya_catalogue", 0, { [BOOST]: "found" })]);
    expect(d.kind === "found" && d.source).toBe("rahasya_catalogue");
  });
  it("curated catalogue outranks community data; the other match is listed, never merged", async () => {
    const d = await discoverByBarcode(BOOST, [src("open_food_facts", 1, { [BOOST]: "found" }), src("rahasya_catalogue", 0, { [BOOST]: "found" })]);
    if (d.kind !== "found") throw new Error(d.kind);
    expect(d.source).toBe("rahasya_catalogue");
    expect(d.payload.from).toBe("rahasya_catalogue");
    expect(d.alsoFoundIn).toEqual(["open_food_facts"]);
  });
  it("alternate representation of the SAME GTIN (UPC-A stored as EAN-13) is found", async () => {
    const off = src("open_food_facts", 1, { ["0" + UPCA]: "found" });
    const d = await discoverByBarcode(UPCA, [off]);
    expect(d.kind === "found" && d.matchedCode).toBe("0" + UPCA);
    expect(off.calls[0]).toBe(UPCA); // the scanned code is always tried first
  });
  it("alternates are bounded", async () => {
    const off = src("open_food_facts", 1, {});
    await discoverByBarcode(UPCA, [off], { maxAlternates: 1 });
    expect(off.calls).toHaveLength(2);
  });
  it("12. absent from every source → none (recovery flow), with each attempt recorded", async () => {
    const d = await discoverByBarcode(BOOST, [src("rahasya_catalogue", 0, {}), src("open_food_facts", 1, {})]);
    expect(d.kind).toBe("none");
    expect(d.kind !== "bad_barcode" && d.attempts.map((a) => a.status)).toEqual(expect.arrayContaining(["not_found"]));
  });
  it("13. one source down does not stop the others", async () => {
    const d = await discoverByBarcode(BOOST, [src("rahasya_catalogue", 0, { [BOOST]: "throw" }), src("open_food_facts", 1, { [BOOST]: "found" })]);
    expect(d.kind === "found" && d.source).toBe("open_food_facts");
  });
  it("13. a failed source + nothing found → unavailable (retry), never 'not found'", async () => {
    const d = await discoverByBarcode(BOOST, [src("rahasya_catalogue", 0, {}), src("open_food_facts", 1, { [BOOST]: "unavailable" })]);
    expect(d.kind).toBe("unavailable");
  });
  it("a failing source is not asked again for alternates (spares its rate limit)", async () => {
    const off = src("open_food_facts", 1, { [UPCA]: "rate_limited" });
    const d = await discoverByBarcode(UPCA, [off]);
    expect(off.calls).toEqual([UPCA]);
    expect(d.kind === "unavailable" && d.rateLimited).toBe(true);
  });
  it("14. a timed-out source is recorded as timeout and the result is retryable", async () => {
    const d = await discoverByBarcode(BOOST, [src("open_food_facts", 1, { [BOOST]: "hang" })], { timeoutMs: 30 });
    expect(d.kind).toBe("unavailable");
    expect(d.kind !== "bad_barcode" && d.attempts[0].status).toBe("timeout");
  });
  it("a source that is not configured (no database locally) does not block a clean none", async () => {
    const d = await discoverByBarcode(BOOST, [src("rahasya_catalogue", 0, { [BOOST]: "not_configured" }), src("open_food_facts", 1, {})]);
    expect(d.kind).toBe("none");
  });
  it("10. an incorrect barcode is caught before any source is asked", async () => {
    const off = src("open_food_facts", 1, {});
    const d = await discoverByBarcode("8909106018328", [off]);
    expect(d).toEqual({ kind: "bad_barcode", scannedCode: "8909106018328", reason: "bad_check_digit" });
    expect(off.calls).toHaveLength(0);
  });
  it("S3: a store-internal code is accepted and sent only to the store master", async () => {
    const off = src("open_food_facts", 1, {});
    const store = src("store_master", 0, { "2012345000009": "found" }, "store_internal");
    const d = await discoverByBarcode("2012345000009", [off, store]);
    expect(d.kind === "found" && d.source).toBe("store_master");
    expect(off.calls).toHaveLength(0);
  });
  it("S3: a store-internal code with no store master goes to recovery (not an error)", async () => {
    expect((await discoverByBarcode("2012345000009", [src("open_food_facts", 1, {})])).kind).toBe("none");
  });
});
