// A2: two-stage discovery. An exact curated or community-agreed record with nutrition settles the scan and Open Food
// Facts is not asked ("skipped"); otherwise OFF is asked; a failure is still never "not found".
import { describe, expect, it, vi } from "vitest";
import { discoverByBarcode, type SourceAdapter } from "./productDiscovery";
import type { ProductCandidate } from "@/contracts/candidate";

type P = { candidates: ProductCandidate[]; nutrition: "available" | "none" };
const cand = (source: ProductCandidate["source"], over: Partial<ProductCandidate> = {}): ProductCandidate =>
  ({ source, sourceId: `${source}-1`, sourceUrl: null, retrievedAt: null, barcode: "8901063011236", brand: "Britannia", name: "Marie Gold", variant: null, packQty: "100", packUnit: "g", packCount: null, packText: null, manufacturer: null, market: "INDIA", countriesTags: [], categoryTags: [], imageUrl: null, isSample: false, evidence: source === "rahasya_catalogue" ? "curated" : "community", ...over }) as ProductCandidate;
const local = (found: boolean, settles: boolean, nutrition: P["nutrition"] = "available"): SourceAdapter<P> => ({
  id: "rahasya_community",
  priority: 1,
  accepts: "gtin",
  settles: () => settles,
  lookup: async () => (found ? { kind: "found", payload: { candidates: [cand("rahasya_community")], nutrition }, sourceRef: null, retrievedAt: null, cached: false } : { kind: "not_found" }),
});
const off = (kind: "found" | "not_found" | "unavailable") => {
  const lookup = vi.fn(async () => (kind === "found" ? { kind: "found" as const, payload: { candidates: [cand("open_food_facts")], nutrition: "available" as const }, sourceRef: null, retrievedAt: null, cached: false } : { kind }));
  return { adapter: { id: "open_food_facts", priority: 2, accepts: "gtin", stage: 2, lookup } as SourceAdapter<P>, lookup };
};

describe("staged discovery", () => {
  it("an exact agreed local record with nutrition skips Open Food Facts", async () => {
    const o = off("found");
    const d = await discoverByBarcode("8901063011236", [local(true, true), o.adapter]);
    expect(o.lookup).not.toHaveBeenCalled();
    expect(d.kind).toBe("found");
    expect(d.kind !== "bad_barcode" && d.kind !== "cancelled" && d.providers.find((p) => p.source === "open_food_facts")?.status).toBe("skipped");
  });
  it("a single unagreed entry (does not settle) still asks Open Food Facts", async () => {
    const o = off("found");
    const d = await discoverByBarcode("8901063011236", [local(true, false), o.adapter]);
    expect(o.lookup).toHaveBeenCalled();
    expect(d.kind === "found" && d.entries.map((e) => e.source).sort()).toEqual(["open_food_facts", "rahasya_community"]);
  });
  it("a local record without nutrition never settles", async () => {
    const o = off("not_found");
    await discoverByBarcode("8901063011236", [local(true, true, "none"), o.adapter]);
    expect(o.lookup).toHaveBeenCalled();
  });
  it("nothing local and OFF down → unavailable, never 'not found'", async () => {
    const d = await discoverByBarcode("8901063011236", [local(false, false), off("unavailable").adapter]);
    expect(d.kind).toBe("unavailable");
  });
});
