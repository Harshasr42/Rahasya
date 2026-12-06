import { beforeEach, describe, expect, it } from "vitest";
import { _memoryBackend, clearSnapshots, deleteSnapshot, getSnapshot, isValidSnapshot, makeSnapshot, putSnapshot } from "./snapshots";
import type { Current } from "./productView";

const cur = { scanId: "x", product: { name: "Boost", barcode: "8909106018327", retrievedAt: "2026-12-01T00:00:00Z" }, nutrients: [], ingredients: "sugar" } as unknown as Current;

describe("saved snapshots", () => {
  beforeEach(() => _memoryBackend());
  it("round-trips a full snapshot with sanity and dates", async () => {
    const s = makeSnapshot("barcode:8909106018327", cur, { state: "consistent", version: "SANITY_V1", findings: [] } as never, false, new Date("2026-12-06T10:00:00Z"));
    expect(await putSnapshot(s)).toBe(true);
    const back = await getSnapshot("barcode:8909106018327");
    expect(back?.current.product.name).toBe("Boost");
    expect(back?.sanity).toEqual({ state: "consistent", version: "SANITY_V1" });
    expect(back?.savedAt).toBe("2026-12-06T10:00:00.000Z");
  });
  it("is a copy: later changes to the product do not leak in", () => {
    const c = structuredClone(cur);
    const s = makeSnapshot("barcode:1", c, null, false);
    c.product.name = "changed";
    expect(s.current.product.name).toBe("Boost");
  });
  it("rejects tampered or foreign records", () => {
    expect(isValidSnapshot(null)).toBe(false);
    expect(isValidSnapshot({ v: 1, key: "evil:<script>", savedAt: "x", sample: false, current: cur })).toBe(false);
    expect(isValidSnapshot({ v: 2, key: "barcode:1", savedAt: "x", sample: false, current: cur })).toBe(false);
    expect(isValidSnapshot({ v: 1, key: "barcode:1", savedAt: "x", sample: false, current: { product: {} } })).toBe(false);
  });
  it("delete and clear all", async () => {
    await putSnapshot(makeSnapshot("barcode:1", cur, null, false));
    await putSnapshot(makeSnapshot("barcode:2", cur, null, false));
    await deleteSnapshot("barcode:1");
    expect(await getSnapshot("barcode:1")).toBeNull();
    expect(await clearSnapshots()).toBe(true);
    expect(await getSnapshot("barcode:2")).toBeNull();
  });
});
