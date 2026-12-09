// A3: community consensus. Exact printed values only, 3 agreeing accounts at least 3 days old, conflicts kept, the full
// identity key must match, versions never overwritten, no contributor trace in what is published.
import { describe, expect, it } from "vitest";
import { evaluateConsensus, type ContribNutrient, type IdentityKey, type PoolEntry } from "./consensus";

const NOW = Date.parse("2026-12-09T12:00:00Z");
const OLD = "2026-11-01T00:00:00Z";
const KEY: IdentityKey = { barcode: "08901063011236", packQty: "100", packUnit: "g", variantKey: "", market: "INDIA", preparation: "as_sold" };
const ESS = (sugar: string, extra: Partial<Record<"energy" | "sodium" | "saturated_fat" | "protein", string>> = {}): ContribNutrient[] => [
  { nutrientId: "energy", value: extra.energy ?? "450", unit: "kcal", basis: "per_100g" },
  { nutrientId: "total_sugars", value: sugar, unit: "g", basis: "per_100g" },
  { nutrientId: "sodium", value: extra.sodium ?? "300", unit: "mg", basis: "per_100g" },
  { nutrientId: "saturated_fat", value: extra.saturated_fat ?? "9", unit: "g", basis: "per_100g" },
  { nutrientId: "protein", value: extra.protein ?? "7", unit: "g", basis: "per_100g" },
];
let n = 0;
const entry = (contributor: string, nutrients: ContribNutrient[], o: Partial<PoolEntry> = {}): PoolEntry => ({
  id: `c${String(++n).padStart(3, "0")}`,
  contributorId: contributor,
  createdAt: `2026-12-0${(n % 8) + 1}T10:00:00Z`,
  accountCreatedAt: OLD,
  blocked: false,
  status: "unconfirmed",
  key: KEY,
  name: "Marie Gold",
  brand: "Britannia",
  variant: null,
  categoryTags: ["en:biscuits"],
  nutrients,
  ...o,
});
const sugar = (r: ReturnType<typeof evaluateConsensus>) => r.version?.nutrients.find((x) => x.nutrientId === "total_sugars")?.value;

describe("evaluateConsensus", () => {
  it("3 identical printed values from 3 accounts publish that exact value", () => {
    const r = evaluateConsensus([entry("a", ESS("25")), entry("b", ESS("25")), entry("c", ESS("25"))], KEY, NOW, null);
    expect(sugar(r)).toBe("25");
    expect(r.version?.valueSources.total_sugars).toEqual({ basis: "community_agreement", agreeing: 3 });
    expect(r.statusUpdates.map((u) => u.status)).toEqual(["agreed", "agreed", "agreed"]);
  });
  it("3 different values within tolerance publish nothing (close but not identical)", () => {
    const r = evaluateConsensus([entry("a", ESS("24.8")), entry("b", ESS("25.0")), entry("c", ESS("25.1"))], KEY, NOW, null);
    expect(r.nutrientStates.total_sugars).toBe("close_not_identical");
    expect(r.version).toBeNull(); // an essential is unpublished → no version
    expect(r.statusUpdates).toEqual([]);
  });
  it("2 identical + 1 close publish the identical printed value, never an average", () => {
    const r = evaluateConsensus([entry("a", ESS("25.0")), entry("b", ESS("25")), entry("c", ESS("25.3"))], KEY, NOW, null);
    expect(["25.0", "25"]).toContain(sugar(r));
    expect(r.version?.valueSources.total_sugars.agreeing).toBe(3);
  });
  it("a large difference marks both sides conflict and keeps every contribution", () => {
    const pool = [entry("a", ESS("25")), entry("b", ESS("25")), entry("c", ESS("40"))];
    const r = evaluateConsensus(pool, KEY, NOW, null);
    expect(r.nutrientStates.total_sugars).toBe("conflict");
    expect(r.version).toBeNull();
    expect(r.statusUpdates.filter((u) => u.status === "conflict").length).toBe(3); // c clashes with a and b
    expect(r.eligible).toHaveLength(3); // nothing dropped
  });
  it("an account younger than 3 days does not count", () => {
    const r = evaluateConsensus([entry("a", ESS("25")), entry("b", ESS("25")), entry("c", ESS("25"), { accountCreatedAt: "2026-12-08T00:00:00Z" })], KEY, NOW, null);
    expect(r.eligible).toHaveLength(2);
    expect(r.version).toBeNull();
  });
  it("one contributor counts once: only their latest entry", () => {
    const pool = [entry("a", ESS("25"), { createdAt: "2026-12-01T00:00:00Z" }), entry("a", ESS("26"), { createdAt: "2026-12-05T00:00:00Z" }), entry("a", ESS("25"), { createdAt: "2026-12-02T00:00:00Z" }), entry("b", ESS("25"))];
    const r = evaluateConsensus(pool, KEY, NOW, null);
    expect(r.eligible).toHaveLength(2);
    expect(r.version).toBeNull();
  });
  it("blocked and rejected entries are ignored; a rejected one is never changed", () => {
    const pool = [entry("a", ESS("25")), entry("b", ESS("25"), { blocked: true }), entry("c", ESS("25"), { status: "rejected" }), entry("d", ESS("25"))];
    const r = evaluateConsensus(pool, KEY, NOW, null);
    expect(r.eligible).toHaveLength(2);
    expect(r.statusUpdates.some((u) => u.id === pool[2].id)).toBe(false);
  });
  it("a different market, preparation, pack or variant never agrees", () => {
    for (const other of [{ ...KEY, market: "OTHER" as const }, { ...KEY, preparation: "prepared" as const }, { ...KEY, packQty: "120" }, { ...KEY, variantKey: "cashew" }]) {
      const r = evaluateConsensus([entry("a", ESS("25")), entry("b", ESS("25")), entry("c", ESS("25"), { key: other })], KEY, NOW, null);
      expect(r.version, JSON.stringify(other)).toBeNull();
    }
    expect(evaluateConsensus([entry("a", ESS("25")), entry("b", ESS("25")), entry("c", ESS("25"), { key: { ...KEY, packQty: "100.0" } })], KEY, NOW, null).version).not.toBeNull(); // same pack, written differently
  });
  it("values in a different unit or basis are never compared together", () => {
    const g = (o: Partial<ContribNutrient>) => ESS("25").map((x) => (x.nutrientId === "total_sugars" ? { ...x, ...o } : x));
    const r = evaluateConsensus([entry("a", ESS("25")), entry("b", ESS("25")), entry("c", g({ basis: "per_100ml" }))], KEY, NOW, null);
    expect(r.version).toBeNull();
  });
  it("versions are never overwritten: same values → no new version; changed values → a new one", () => {
    const pool = [entry("a", ESS("25")), entry("b", ESS("25")), entry("c", ESS("25"))];
    const first = evaluateConsensus(pool, KEY, NOW, null).version!;
    const frozen = JSON.stringify(first);
    expect(evaluateConsensus(pool, KEY, NOW, first).version).toBeNull();
    const changed = [entry("a", ESS("26")), entry("b", ESS("26")), entry("c", ESS("26"))];
    expect(sugar(evaluateConsensus(changed, KEY, NOW, first))).toBe("26");
    expect(JSON.stringify(first)).toBe(frozen);
  });
  it("an admin may pick one of the SUBMITTED values for a close case, nothing else", () => {
    const pool = [entry("a", ESS("24.8")), entry("b", ESS("25.0")), entry("c", ESS("25.1"))];
    expect(evaluateConsensus(pool, KEY, NOW, null, { total_sugars: "24.9" }).version).toBeNull();
    const r = evaluateConsensus(pool, KEY, NOW, null, { total_sugars: "25.0" });
    expect(sugar(r)).toBe("25.0");
    expect(r.version?.basis).toBe("admin");
    expect(r.version?.valueSources.total_sugars).toEqual({ basis: "admin", agreeing: 1 });
  });
  it("published facts carry no contributor or contribution ids; evidence is per nutrient", () => {
    const pool = [entry("a", ESS("25")), entry("b", ESS("25")), entry("c", ESS("25"))];
    const v = evaluateConsensus(pool, KEY, NOW, null).version!;
    const facts = JSON.stringify({ ...v, evidence: undefined });
    for (const e of pool) expect(facts).not.toContain(e.id);
    expect(facts).not.toMatch(/contributor|"a"|"b"/);
    expect(v.evidence.filter((x) => x.nutrientId === "total_sugars")).toHaveLength(3);
  });
  it("category tags are kept only when every supporting entry agrees", () => {
    const pool = [entry("a", ESS("25")), entry("b", ESS("25")), entry("c", ESS("25"), { categoryTags: ["en:cakes"] })];
    expect(evaluateConsensus(pool, KEY, NOW, null).version?.categoryTags).toEqual([]);
  });
});
