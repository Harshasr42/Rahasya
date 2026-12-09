// R2: bill names → candidates. Deterministic, never a guess: a pack that disagrees is out, one word is never enough,
// an unbranded line stays unidentified, a busy source is "retry later" (never "not found").
import { describe, expect, it, vi } from "vitest";
import type { CatalogueProduct } from "@/types/catalogue";
import type { ProductCandidate } from "@/contracts/candidate";
import { identifyBill, score, type IdentifyDeps } from "./billIdentify";

const cat = (id: string, brand: string, name: string, netQty: string, variant = ""): CatalogueProduct =>
  ({ id, brand, name, variant, netQty, netUnit: "g", barcode: null, category: "x", servingQty: null, servingUnit: null, ingredients: null, allergensDeclared: null, fssaiLicence: null, evidenceStatus: "double_transcribed", lastVerifiedAt: "2026-12-01", recallStatus: "not_checked_by_app", nutrients: [], isSample: false }) as CatalogueProduct;
const off = (barcode: string, brand: string, name: string, packQty: string): ProductCandidate =>
  ({ source: "off_search", sourceId: barcode, barcode, brand, name, variant: null, packQty, packUnit: "g", packCount: null, packText: `${packQty} g` }) as ProductCandidate;
const line = (name: string, o: Partial<{ suggestedName: string; packText: string; isFood: boolean }> = {}) => ({ name, suggestedName: o.suggestedName ?? null, packText: o.packText ?? null, isFood: o.isFood ?? null });
const deps = (catalogue: CatalogueProduct[] | null, offRes: ProductCandidate[] | "busy" = []): IdentifyDeps & { calls: { cat: number; off: number } } => {
  const calls = { cat: 0, off: 0 };
  return {
    calls,
    catalogue: vi.fn(async () => (calls.cat++, catalogue)),
    off: vi.fn(async () => (calls.off++, offRes === "busy" ? { kind: "busy" as const } : { kind: "ok" as const, candidates: offRes })),
  };
};
const marie250 = cat("m250", "Britannia", "Marie Gold", "250");
const marie120 = cat("m120", "Britannia", "Marie Gold", "120");

describe("score", () => {
  it("reads Indian bill abbreviations: brand prefix, word prefix, consonant skeleton", () => {
    expect(score("BRIT MARIE GOLD", null, { brand: "Britannia", name: "Marie Gold", variant: null, pack: { qty: null, unit: null, count: null } })).toBeGreaterThan(0.8);
    expect(score("PARLE BSCT", null, { brand: "Parle", name: "Parle-G Biscuits", variant: null, pack: { qty: null, unit: null, count: null } })).not.toBeNull();
  });
  it("one word is never enough; without a brand word every word must fit", () => {
    const p = { brand: "Aashirvaad", name: "Whole Wheat Atta", variant: null, pack: { qty: null, unit: null, count: null } };
    expect(score("ATTA", null, p)).toBeNull();
    expect(score("WHEAT ATTA FRESH", null, p)).toBeNull();
  });
});

describe("identifyBill", () => {
  it("one clear candidate → suggested; the pack printed in the name must agree", async () => {
    const [r] = await identifyBill([line("BRIT MARIE GOLD 250G")], deps([marie250, marie120]));
    expect(r.status).toBe("suggested");
    expect(r.candidates.map((c) => c.catalogueId)).toEqual(["m250"]);
  });
  it("a pack mismatch is never suggested, even as the only candidate", async () => {
    const [r] = await identifyBill([line("BRIT MARIE GOLD", { packText: "250G" })], deps([marie120], [off("8901063011236", "Britannia", "Marie Gold", "120")]));
    expect(r).toEqual({ status: "unidentified", candidates: [] });
  });
  it("close candidates → choose (2–3), in a stable order", async () => {
    const [r] = await identifyBill([line("MAGGI NOODLES")], deps([cat("a", "Maggi", "Masala Noodles", "70"), cat("b", "Maggi", "Atta Noodles", "70"), cat("c", "Maggi", "Chicken Noodles", "70"), cat("d", "Maggi", "Cuppa Noodles", "70")]));
    expect(r.status).toBe("choose");
    expect(r.candidates.length).toBe(3);
    expect(r.candidates.map((c) => c.catalogueId)).toEqual(["a", "b", "c"]);
  });
  it("unbranded ATTA → unidentified (never 'loose'), and no lookup is spent on it", async () => {
    const d = deps([cat("x", "Aashirvaad", "Atta", "1000")]);
    const [r] = await identifyBill([line("ATTA")], d);
    expect(r.status).toBe("unidentified");
    expect(d.calls).toEqual({ cat: 0, off: 0 });
  });
  it("catalogue first; OFF text search only when the catalogue has no answer", async () => {
    const d = deps([], [off("8901725181222", "Sunfeast", "Dark Fantasy Choco Fills", "75")]);
    const [r] = await identifyBill([line("SUNFEAST DARK FANTASY")], d);
    expect(r.status).toBe("suggested");
    expect(r.candidates[0]).toMatchObject({ source: "off_search", barcode: "8901725181222" });
    const d2 = deps([marie250], [off("1", "x", "y", "1")]);
    await identifyBill([line("BRIT MARIE GOLD")], d2);
    expect(d2.calls.off).toBe(0);
  });
  it("falls back to the reader's suggested name when the printed one finds nothing", async () => {
    const [r] = await identifyBill([line("BMG 250", { suggestedName: "Britannia Marie Gold", packText: "250G" })], deps([marie250]));
    expect(r.status).toBe("suggested");
  });
  it("repeated / equivalent lines are looked up once", async () => {
    const d = deps([marie250]);
    const out = await identifyBill([line("BRIT MARIE GOLD"), line("brit  marie gold"), line("BRIT MARIE GOLD")], d);
    expect(d.calls.cat).toBe(1);
    expect(out.map((r) => r.status)).toEqual(["suggested", "suggested", "suggested"]);
  });
  it("over the OFF budget (busy) → pending_retry, never unidentified", async () => {
    const [r] = await identifyBill([line("UNKNOWN BRAND CHIPS")], deps([], "busy"));
    expect(r.status).toBe("pending_retry");
    const [r2] = await identifyBill([line("UNKNOWN BRAND CHIPS")], deps(null, []));
    expect(r2.status).toBe("pending_retry"); // catalogue unreadable is also "later"
  });
  it("not_food only when the reader said is_food === false", async () => {
    const d = deps([marie250]);
    const [a, b] = await identifyBill([line("SURF EXCEL BAR", { isFood: false }), line("SURF EXCEL CAKE")], d);
    expect(a.status).toBe("not_food");
    expect(b.status).toBe("unidentified");
  });
  it("at most 2 lines are looked up at once", async () => {
    let inFlight = 0;
    let peak = 0;
    const d: IdentifyDeps = {
      catalogue: async () => {
        peak = Math.max(peak, ++inFlight);
        await new Promise((r) => setTimeout(r, 5));
        inFlight--;
        return [];
      },
      off: async () => ({ kind: "ok", candidates: [] }),
    };
    await identifyBill(["AA BB", "CC DD", "EE FF", "GG HH", "II JJ"].map((n) => line(n)), d, 2);
    expect(peak).toBe(2);
  });
});
