// Proof of budget isolation: Retail can use at most 3 of the 8 OFF search slots in any minute, so the Search screen
// keeps at least 5. Covered for the in-process window and for the shared (cross-instance) limiter.
import { describe, expect, it } from "vitest";
import { createFeatureAllow, memoryBudget, OFF_BUDGET_PER_MIN, OFF_FEATURE_SEARCH_PER_MIN } from "./client";

const sharedCounter = (now: () => number) => {
  const hits: number[] = [];
  return async (cap: number) => {
    const t = now();
    while (hits.length && t - hits[0] >= 60_000) hits.shift();
    if (hits.length >= cap) return false;
    hits.push(t);
    return true;
  };
};

async function run(retailFirst: number, general: number, shared: (cap: number) => Promise<boolean>, now: () => number) {
  const providerWindow = memoryBudget(now);
  let providerCalls = 0;
  const provider = async (b: "product" | "search") => (providerCalls++, providerWindow(b));
  const retail = createFeatureAllow({ cap: OFF_FEATURE_SEARCH_PER_MIN.retail, shared, provider, now });
  let retailOk = 0;
  for (let i = 0; i < retailFirst; i++) if (await retail("search")) retailOk++;
  const providerCallsByRetail = providerCalls;
  let generalOk = 0;
  for (let i = 0; i < general; i++) if (await provider("search")) generalOk++;
  return { retailOk, generalOk, providerCallsByRetail };
}

describe("OFF search budget isolation", () => {
  it("50 retail attempts take at most 3 slots; general search still gets ≥ 5 (in-process window)", async () => {
    let t = 1_000_000;
    const now = () => t;
    const r = await run(50, 20, sharedCounter(now), now);
    expect(OFF_BUDGET_PER_MIN.search).toBe(8);
    expect(r.retailOk).toBeLessThanOrEqual(3);
    expect(r.providerCallsByRetail).toBe(3); // refused retail requests never touched the provider counter
    expect(r.generalOk).toBeGreaterThanOrEqual(5);
    t += 60_000; // next window: retail gets its 3 again
    expect((await run(10, 0, sharedCounter(now), now)).retailOk).toBe(3);
  });
  it("the shared limiter caps retail across instances, and fails closed", async () => {
    const t = 5_000_000;
    const now = () => t;
    const shared = sharedCounter(now); // one counter, two server instances
    const a = await run(10, 0, shared, now);
    const b = await run(10, 0, shared, now);
    expect(a.retailOk + b.retailOk).toBe(3);
    const down = await run(10, 8, async () => Promise.reject(new Error("rate_limit_unavailable")), now);
    expect(down).toEqual({ retailOk: 0, generalOk: 8, providerCallsByRetail: 0 });
  });
  it("retail never takes a product-lookup slot", async () => {
    const allow = createFeatureAllow({ cap: 3, shared: async () => true, provider: async () => true });
    expect(await allow("product")).toBe(false);
  });
});
