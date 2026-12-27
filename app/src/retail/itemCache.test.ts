import { describe, expect, it } from "vitest";
import { CACHE_MAX, createItemCache, memoryItemBackend, type ItemBackend } from "./itemCache";

const item = (n: number) => ({ barcode: String(8900000000000 + n), name: `Item ${n}`, category: "Biscuits", pricePaise: 1000 + n });

describe("store item cache", () => {
  it("remembers and answers repeat lookups from memory in well under 20 ms", async () => {
    const c = createItemCache(memoryItemBackend());
    await c.remember(item(1));
    const t0 = performance.now();
    for (let i = 0; i < 1000; i++) c.get(item(1).barcode);
    expect((performance.now() - t0) / 1000).toBeLessThan(20);
    expect(c.get(item(1).barcode)?.pricePaise).toBe(1001);
  });
  it("reloads from the backend", async () => {
    const b = memoryItemBackend();
    await createItemCache(b).remember(item(2));
    const c2 = createItemCache(b);
    expect(await c2.load()).toEqual({ ok: true });
    expect(c2.get(item(2).barcode)?.name).toBe("Item 2");
  });
  it("rejects anything that is not product + price (no phone numbers, bad barcodes)", async () => {
    const c = createItemCache(memoryItemBackend());
    expect(await c.remember({ ...item(3), barcode: "98765 43210" })).toEqual({ ok: false, reason: "invalid" });
    expect(await c.remember({ ...item(3), pricePaise: -1 })).toEqual({ ok: false, reason: "invalid" });
    expect(c.all()).toHaveLength(0);
  });
  it("a failing backend is a typed result and the memory copy still serves", async () => {
    const bad: ItemBackend = { loadAll: async () => Promise.reject(new Error("x")), put: async () => Promise.reject(new Error("x")), del: async () => undefined };
    const c = createItemCache(bad);
    expect(await c.load()).toEqual({ ok: false, reason: "storage" });
    expect(await c.remember(item(4))).toEqual({ ok: false, reason: "storage" });
    expect(c.get(item(4).barcode)).toBeDefined();
  });
  it("drops the oldest beyond the cap", async () => {
    const c = createItemCache(null);
    for (let i = 0; i < CACHE_MAX + 3; i++) await c.remember(item(i));
    expect(c.all()).toHaveLength(CACHE_MAX);
    expect(c.get(item(0).barcode)).toBeUndefined();
  });
});
