import { describe, expect, it } from "vitest";
import { buildPhotoEntry } from "@/contracts";
import type { ProductCandidate } from "@/contracts/candidate";
import { buildRecovery } from "./recovery";

const cand: ProductCandidate = { source: "open_food_facts", sourceId: "8901063139374", sourceUrl: null, retrievedAt: null, barcode: "8901063139374", brand: "Britannia", name: "Bourbon", variant: null, packQty: "60", packUnit: "g", packCount: null, packText: "60g", manufacturer: null, market: "OTHER", countriesTags: ["en:france"], categoryTags: [], imageUrl: null, isSample: false, evidence: "community" };
const img = (slot: "nutrition" | "front") => ({ slot, localRef: `ref-${slot}`, original: { type: "image/jpeg", bytes: 1000 }, prepared: { type: "image/jpeg" as const, bytes: 800, width: 800, height: 600 }, qualityVersion: "QUALITY_V1" as const, warnings: [], userAcceptedWarnings: false });

describe("recovery context", () => {
  it("keeps the barcode, the query, the turned-down candidates and each provider's outcome", () => {
    const r = buildRecovery({ reason: "rejected", barcode: "8901063139374", query: "  bourbon  ", candidates: [cand], providers: [{ source: "open_food_facts", status: "match" }] })!;
    expect(r).toMatchObject({ barcode: "8901063139374", query: "bourbon", reason: "rejected", providers: [{ source: "open_food_facts", status: "match" }] });
    expect(r.candidates[0].brand).toBe("Britannia");
  });
  it("keeps photo REFERENCES from an earlier photo entry (strings only — never a Blob or File)", () => {
    const entry = buildPhotoEntry([img("nutrition"), img("front")], "8901063139374")!;
    const r = buildRecovery({ reason: "no_match", barcode: "8901063139374", entry })!;
    expect(r.photoRefs).toEqual([{ slot: "nutrition", localRef: "ref-nutrition" }, { slot: "front", localRef: "ref-front" }]);
    expect(() => JSON.stringify(r)).not.toThrow();
    expect(JSON.parse(JSON.stringify(r))).toEqual(r); // plain JSON round trip (sessionStorage-safe)
  });
  it("no photo entry → no photo refs; empty query → null", () => {
    const r = buildRecovery({ reason: "no_match", query: "   " })!;
    expect(r).toMatchObject({ photoRefs: [], query: null, barcode: null });
  });
  it("a malformed barcode is refused rather than stored", () => {
    expect(buildRecovery({ reason: "no_match", barcode: "abc" })).toBeNull();
  });
});
