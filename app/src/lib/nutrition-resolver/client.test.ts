// The app's side of the resolver: every server answer becomes exactly one honest next step, and what a product carries
// keeps other packs, web pages and estimates from passing as this packet.
import { describe, expect, it, vi } from "vitest";
import found from "../__fixtures__/off-v3.6-product-found.json";
import { familyCheck } from "@/family/basketFit";
import { amountsFor } from "@/family/amounts";
import { productFit } from "@/family/productFit";
import { readOffBody } from "@/lib/off/lookup";
import { approxAmounts, badgeOf, fitInput, mayKeepCopy, notThisPacket, quickActions, quickSource, recentRef, type Current } from "@/lib/productView";
import { compareTwo } from "@/nutrition/compareTwo";
import { rec } from "@/nutrition/testkit";
import { checkItems } from "@/retail/basketItems";
import { compareSide, scanFromSide, sideFromScan } from "@/saved/build";
import { nutritionSummary } from "@/share/nutritionSummary";
import { trustLine } from "@/trust/line";
import type { NutrientRecord, Portion } from "@/types/nutrition";
import { discoverByBarcode, type DiscoveryOptions } from "@/products/productDiscovery";
import { createOffAdapter } from "@/products/sources/off";
import { packFromCache } from "./layers/layer1-cache";
import { commonFood, estimateFromFood, estimateFromIngredients } from "./layers/layer5-estimate";
import { mergeLayers, type LayerResult } from "./merger";
import { resolveProduct, type ResolveDeps } from "./orchestrator";
import { productView, resolvedView } from "./view";
import { labelForm, readEstimate, readResolved, type Lookup } from "./client";
import { labelToCurrent } from "./toCurrent";

const CODE = "8901063139374";
const OTHER = "8901063139206";
type Off = Extract<ReturnType<typeof readOffBody>, { kind: "ok" }>;
const off = (code = CODE) => structuredClone(readOffBody(found.body, code, "2026-12-27T00:00:00Z")) as Off;
const ask = async (answer: () => Promise<unknown>, more: Partial<ResolveDeps> = {}, code = CODE): Promise<Lookup> => {
  const deps = { discover: (c: string, o: DiscoveryOptions) => discoverByBarcode(c, [createOffAdapter(answer as never)], { ...o, evidence: { expectedMarket: "INDIA" } }), findPacks: async () => [], web: { state: async () => "off", run: vi.fn() }, ...more } as unknown as ResolveDeps;
  return readResolved(200, JSON.parse(JSON.stringify(resolvedView(await resolveProduct({ barcode: code }, deps)))), code);
};
const product = (l: Lookup): Current => {
  if (l.k !== "product") throw new Error(`expected a product, got ${l.k}`);
  return l.current;
};
const member = { id: "m", name: "Ravi", ageBand: "adult" as const, diet: "unspecified" as const, allergens: ["milk" as const], references: [], age: null };
const g100: Portion = { kind: "quantity", value: "100", unit: "g" };

describe("readResolved", () => {
  it("an exact record keeps its own id and says it was settled automatically", async () => {
    const l = await ask(async () => off());
    expect(product(l)).toMatchObject({ scanId: `off:${CODE}`, product: { dataSource: "open_food_facts", barcode: CODE } });
    expect(l.k === "product" && l.settled?.identity.verdict).toBe("exact");
    expect(recentRef(product(l), null)).toEqual({ kind: "barcode", ref: CODE });
    expect(badgeOf(quickSource(product(l), false))).toBeNull(); // Open Food Facts is named, never "Read from your label"
  });
  it("nobody has it → first; a source down → never first, with a retry; a shop code → never first", async () => {
    expect(await ask(async () => ({ kind: "not_found" }))).toMatchObject({ k: "capture", first: true, known: null, message: null, retry: false });
    expect(await ask(async () => ({ kind: "unavailable" }))).toMatchObject({ k: "capture", first: false, message: "lookup.serviceUnavailable", retry: true });
    expect(await ask(async () => ({ kind: "not_found" }), {}, "2012345000009")).toMatchObject({ k: "capture", first: false, storeInternal: true });
    const broken = await ask(async () => null, { discover: async () => { throw new Error("x"); } });
    expect(broken).toMatchObject({ k: "capture", first: false, message: "lookup.unavailable", retry: true });
  });
  it("a source that is not set up means we cannot say nobody has it", async () => {
    const r = await resolveProduct({ barcode: CODE }, { discover: (c: string, o: DiscoveryOptions) => discoverByBarcode(c, [createOffAdapter((async () => ({ kind: "not_found" })) as never), { id: "rahasya_community", priority: 1, accepts: "gtin", lookup: async () => ({ kind: "not_configured" }) } as never], o), findPacks: async () => [], web: { state: async () => "off" } } as unknown as ResolveDeps);
    expect(resolvedView(r).first).toBe(false);
  });
  it("identified without nutrition → the known product goes to the label step", async () => {
    const l = await ask(async () => ({ ...off(), kind: "incomplete", reason: "no_packaging_nutrition", data: { ...off().data, nutrients: [] } }));
    expect(l).toMatchObject({ k: "capture", first: false, known: { entry: { candidate: { barcode: CODE } } } });
  });
  it("another market → confirm; wrong digits → check; a bad body or an HTTP error → words, never a product", async () => {
    const o = off();
    o.identity = { ...o.identity!, market: "OTHER", countriesTags: ["en:france"] };
    expect((await ask(async () => o)).k).toBe("confirm");
    expect((await ask(async () => off(), {}, "8901063139375")).k).toBe("check_barcode");
    expect(readResolved(200, { status: "ok", next: "none" }, CODE)).toMatchObject({ k: "error", message: "lookup.unrecognised" });
    expect(readResolved(429, { error: { code: "rate_limited" } }, CODE)).toMatchObject({ k: "error", retry: true });
  });
});

describe("another pack's values", async () => {
  const big = off();
  big.data.ingredients = "Wheat flour, sugar, milk solids";
  const pack = packFromCache({ key: OTHER, payload: big, same_company: true })!;
  const small = { ...off(), kind: "incomplete", reason: "no_packaging_nutrition", data: { ...off().data, nutrients: [], ingredients: null, allergenTags: [], tracesTags: [] } };
  const c = product(await ask(async () => small, { findPacks: async () => [pack] }));

  it("are named as such, can be looked up again, and are never this packet's own", () => {
    expect(c).toMatchObject({ scanId: `res:${CODE}`, product: { dataSource: "other_pack", barcode: CODE }, finding: { clears: false } });
    expect(c.finding!.fromPack).toBeTruthy();
    expect(badgeOf(quickSource(c, false))).toBe("estimated");
    expect(recentRef(c, null)).toEqual({ kind: "barcode", ref: CODE });
    expect(notThisPacket(c.product)).toBe(true);
    expect(quickActions(c, false).compare).toBe(false);
    expect(trustLine(c, null, null).basis).toBe("other_pack");
  });
  it("warn about an allergen, and never clear one — on the product and basket pages alike", () => {
    const fit = (allergens: ("milk" | "fish")[]) => productFit({ ...fitInput(c), sanity: null, amounts: amountsFor(c.nutrients, g100) }, [{ ...member, allergens }])[0];
    expect(fit(["milk"]).state).toBe("avoid");
    expect(fit(["fish"])).toMatchObject({ state: "check", reasons: [{ kind: "not_this_label" }] });
    const item = checkItems([{ id: "i0", code: CODE, name: null, loose: false, qty: 1, weight: null, title: "x", stored: null, answer: { k: "found", current: c } }]);
    expect(familyCheck(item, [member])[0].avoid).toHaveLength(1);
    expect(familyCheck(item, [{ ...member, allergens: ["fish"] }])[0]).toMatchObject({ fits: 0, check: [{ reason: { kind: "not_this_label" } }] });
  });
  it("keep their source through a saved comparison and in shared text", () => {
    const side = sideFromScan(c);
    expect(side.source).toBe("other_pack");
    expect(scanFromSide(side).product.dataSource).toBe("other_pack");
    expect(nutritionSummary(c, g100, "en")).toContain(`From the ${c.finding!.fromPack} pack`);
  });
});

describe("one person's shared entry", () => {
  it("may warn but no longer clears", () => {
    const c = (evidenceStatus: NutrientRecord["evidenceStatus"]) => ({ product: { dataSource: "community" as const } as Current["product"], nutrients: [rec({ source: "community", evidenceStatus })], ingredients: "Rice" });
    expect(fitInput(c("community_single")).clears).toBe(false);
    expect(fitInput(c("community_conflict")).clears).toBe(false);
    expect(fitInput(c("community_agreed")).clears).toBe(true);
  });
});

const view = (...l: LayerResult[]) => JSON.parse(JSON.stringify(productView(mergeLayers(l))));
describe("readEstimate", () => {
  const samosa = commonFood("samosa")!;
  const food = () => {
    const e = readEstimate({ status: "estimate", view: view(estimateFromFood(samosa)), food: { id: samosa.id, name: samosa.name, portions: samosa.portions } }, null);
    if (e.k !== "product") throw new Error(e.k);
    return e.current;
  };
  it("a named food: its sizes, no barcode, only on this device", () => {
    const c = food();
    expect(c).toMatchObject({ product: { name: samosa.name, dataSource: "estimate", barcode: null }, finding: { estimated: true, portions: [...samosa.portions] } });
    expect(c.scanId).toMatch(/^local:[0-9a-f-]{36}$/);
  });
  it("is never held against a limit, counted in a day, compared, or 'passed' by our own checks", () => {
    const c = food();
    expect(Object.values(amountsFor(c.nutrients, g100)).every((a) => a.value === null)).toBe(true);
    const limit = { ...member, allergens: [], references: [{ nutrientId: "sodium", value: "0.001", unit: "g", type: "personal_limit", label: "your_limit" }] } as never;
    expect(productFit({ ...fitInput(c), sanity: null, amounts: amountsFor(c.nutrients, g100) }, [limit])[0].reasons.some((r) => r.kind === "over_limit" || r.kind === "not_declared")).toBe(false);
    const label = compareSide(sideFromScan({ scanId: "x", product: c.product, nutrients: [rec()] }));
    expect(compareTwo(compareSide(sideFromScan(c)), label)).toEqual({ status: "not_comparable", reason: "estimate" });
    expect(trustLine(c, null, null)).toMatchObject({ basis: "estimate", passed: 0, toCheck: [] });
  });
  it("shows ≈ and the range for this portion, on screen and in shared text", () => {
    const l = estimateFromIngredients("Wheat flour (70%), sugar (20%), palm oil (10%)")!;
    const e = readEstimate({ status: "estimate", view: view(l), front: { brand: "B", name: "N", flavour: null } }, CODE);
    if (e.k !== "product") throw new Error(e.k);
    expect(e.current.product).toMatchObject({ name: "N", brand: "B", barcode: CODE });
    const a = approxAmounts(e.current.nutrients, { kind: "quantity", value: "50", unit: "g" });
    expect(a.energy).toMatch(/^≈ \d+–\d+ kcal$/);
    const half = Number(/≈ (\d+)/.exec(a.energy!)![1]);
    const whole = Number(/≈ (\d+)/.exec(approxAmounts(e.current.nutrients, g100).energy!)![1]);
    expect(Math.abs(whole - 2 * half)).toBeLessThanOrEqual(1);
    expect(nutritionSummary(e.current, g100, "en")).toContain("Energy: ≈");
    expect(e.current.finding!.missing).toContain("sodium_mg");
  });
  it("ingredients only: every value unknown, the allergy check still answers", () => {
    const e = readEstimate({ status: "ingredients_only", view: view({ layer: 4, origin: "your_packet", product: {}, nutrients: [], ingredients: "Milk solids" }) }, CODE, { brand: null, name: "Kept", flavour: null });
    if (e.k !== "product") throw new Error(e.k);
    expect(e.current.nutrients).toEqual([]);
    expect(e.current.product.name).toBe("Kept"); // from the earlier front photo
    expect(e.current.finding!.missing).toHaveLength(8);
    expect(productFit({ ...fitInput(e.current), sanity: null, amounts: amountsFor([], g100) }, [member])[0].state).toBe("avoid");
  });
  it("every other status has its own step; anything unknown is an error, never a product", () => {
    expect(readEstimate({ status: "choose_food", foods: [] }, null)).toEqual({ k: "foods", foods: [] });
    expect(readEstimate({ status: "need_ingredients", front: { brand: "B", name: "N", flavour: null } }, null)).toMatchObject({ k: "need_ingredients", front: { name: "N" } });
    for (const s of ["use_label_reader", "retake", "cannot_estimate"]) expect(readEstimate({ status: s }, null)).toEqual({ k: s });
    for (const b of [null, {}, { status: "estimate" }, { status: "ok" }, { status: "foods", foods: [{ id: 1 }] }]) expect(readEstimate(b, null).k).toBe("error");
  });
});

describe("a label that was read", () => {
  const scan = (over: Partial<NutrientRecord>) => labelToCurrent({ scanId: "5c3a0000-0000-4000-8000-0000000000a1", product: { name: "A", brand: null, variant: null, netQty: null, netUnit: null, servingQty: null, servingUnit: null, piecesPerServing: null, fssaiLicence: null }, nutrients: [rec(over)] }, CODE);
  it("accepted but not confirmed: 'Read from your label', never 'confirmed by you'", () => {
    const c = scan({ extractionState: "awaiting_confirmation", evidenceStatus: "live_decoded" });
    expect(quickSource(c, false)).toBe("photo_read");
    expect(badgeOf("photo_read")).toBe("label");
    expect(trustLine(c, null, null).toCheck).toEqual([]); // it passed its checks when it was read
    expect(trustLine(scan({ extractionState: "awaiting_confirmation", evidenceStatus: "extracted_from_package_photo" }), null, null).toCheck).toHaveLength(1);
    expect(nutritionSummary(c, { kind: "servings", count: "1" }, "en")).toMatch(/Total sugars?: 12/i);
    expect(nutritionSummary(c, { kind: "servings", count: "1" }, "en")).toContain("not confirmed yet");
    expect(quickSource(scan({}), false)).toBe("photo");
  });
  it("web values are never kept on the device", () => {
    expect(mayKeepCopy({ nutrients: [rec({ source: "web" })] })).toBe(false);
    expect(mayKeepCopy({ nutrients: [rec()] })).toBe(true);
  });
});

describe("sharing with the label photo", () => {
  const store = (value: string | null | Error) => vi.stubGlobal("localStorage", { getItem: () => { if (value instanceof Error) throw value; return value; }, setItem: () => undefined });
  const form = (code: string | null) => labelForm({ nutrition: new Blob(["x"]) }, "tok", code);
  it("on by default for a real barcode; off when switched off, unreadable, or not a real barcode", () => {
    store(null);
    expect([form(CODE).get("share"), form(CODE).get("barcode")]).toEqual(["1", CODE]);
    expect(form("2012345000009").get("share")).toBeNull();
    expect(form(null).get("share")).toBeNull();
    store("off");
    expect(form(CODE).get("share")).toBeNull();
    store(new Error("blocked"));
    expect(form(CODE).get("share")).toBeNull();
    vi.unstubAllGlobals();
  });
});
