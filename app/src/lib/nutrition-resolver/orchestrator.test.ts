// The waterfall end to end, every source mocked: it always ends in a next step, never in "not found" or an exception.
import { describe, expect, it, vi } from "vitest";
import found from "../__fixtures__/off-v3.6-product-found.json";
import { readOffBody } from "@/lib/off/lookup";
import type { NutrientId } from "@/types/nutrition";
import type { Discovery, DiscoveryOptions } from "@/products/productDiscovery";
import { discoverByBarcode } from "@/products/productDiscovery";
import { createOffAdapter } from "@/products/sources/off";
import type { SourceHit } from "@/products/sources/types";
import { packFromCache } from "./layers/layer1-cache";
import type { WebResult } from "./layers/layer3-web";
import { resolveProduct, type ResolveDeps } from "./orchestrator";
import { rec } from "@/nutrition/testkit";

const CODE = "8901063139374";
const NEW = "8901063139206";
const AT = "2026-12-27T00:00:00Z";
type Off = ReturnType<typeof readOffBody>;
const record = (drop: NutrientId[] | "all" = [], ingredients: string | null = "Wheat flour, sugar") => {
  const r = structuredClone(readOffBody(found.body, CODE, AT)) as Extract<Off, { kind: "ok" }>;
  r.data.nutrients = drop === "all" ? [] : r.data.nutrients.map((n) => (drop.includes(n.nutrientId) ? { ...n, declaredValue: null, declaredUnit: null, unavailableReason: "not_extracted" } : n));
  r.data.ingredients = ingredients;
  return drop === "all" ? ({ ...r, kind: "incomplete", reason: "no_packaging_nutrition" } as unknown as Off) : r;
};
const sources = (off: () => Promise<Off | { kind: "not_found" | "unavailable" }>) => (code: string, o: DiscoveryOptions): Promise<Discovery<SourceHit>> => discoverByBarcode(code, [createOffAdapter(off as never)], { ...o, evidence: { expectedMarket: "INDIA" } });
const deps = (o: Partial<ResolveDeps> = {}, web: "available" | "off" | "sign_in" | "tried" = "available", result: WebResult = { kind: "nothing" }) => {
  const run = vi.fn(async () => result);
  return { run, deps: { discover: sources(async () => ({ kind: "not_found" })), findPacks: async () => [], web: { state: async () => web, run }, ...o } as ResolveDeps };
};
const bigPack = () => packFromCache({ key: CODE, payload: record(), same_company: true })!;
const web: WebResult = { kind: "found", layer: { layer: 3, origin: "web", product: {}, nutrients: [rec({ nutrientId: "energy", declaredValue: "480", declaredUnit: "kcal", basis: "per_100g", source: "web", evidenceStatus: "web_listing", extractionState: "external_record" })], ingredients: null, links: [{ title: "t", url: "https://a.example" }] } };

describe("resolveProduct", () => {
  it("every layer fails → photograph the label, a valid answer, nothing thrown", async () => {
    const boom = async () => { throw new Error("down"); };
    const r = await resolveProduct({ barcode: CODE, web: true }, { discover: boom, findPacks: boom, web: { state: boom, run: boom } } as unknown as ResolveDeps);
    expect(r).toMatchObject({ next: "capture_label", retry: true, payload: null });
    const { deps: d, run } = deps({}, "available", { kind: "failed" });
    expect(await resolveProduct({ barcode: CODE, web: true }, d)).toMatchObject({ next: "capture_label", retry: false, web: "searched", payload: null });
    expect(run).toHaveBeenCalledOnce();
  });
  it("a complete record needs nothing more", async () => {
    const { deps: d, run } = deps({ discover: sources(async () => record()) });
    expect(await resolveProduct({ barcode: CODE, web: true }, d)).toMatchObject({ next: "none", missing: [], web: "not_needed", payload: { energy_kcal: 493.5 } });
    expect(run).not.toHaveBeenCalled();
  });
  it("a partial record opens at once and NEVER triggers the paid search, even when asked", async () => {
    for (const drop of [["added_sugars"], ["energy", "protein", "total_sugars", "added_sugars", "saturated_fat"]] as NutrientId[][]) {
      const { deps: d, run } = deps({ discover: sources(async () => record(drop, null)) });
      const r = await resolveProduct({ barcode: CODE, web: true }, d);
      expect(r).toMatchObject({ next: "optional_label", web: "not_needed" });
      expect(r.missing).toContain("added_sugar_g");
      expect(run).not.toHaveBeenCalled();
    }
  });
  it("no nutrition anywhere: the paid search is offered, and runs only when the caller says so", async () => {
    const { deps: d, run } = deps({ discover: sources(async () => record("all")) }, "available", web);
    expect(await resolveProduct({ barcode: CODE }, d)).toMatchObject({ next: "capture_label", web: "available" });
    expect(run).not.toHaveBeenCalled();
    const r = await resolveProduct({ barcode: CODE, web: true }, d);
    expect(r).toMatchObject({ next: "optional_label", web: "searched", payload: { energy_kcal: 480, source_layer: 3 } });
    expect(run).toHaveBeenCalledWith({ barcode: CODE, brand: expect.any(String), name: expect.any(String) });
    for (const s of ["off", "sign_in", "tried"] as const) {
      const x = deps({}, s, web);
      expect(await resolveProduct({ barcode: CODE, web: true }, x.deps)).toMatchObject({ next: "capture_label", web: s });
      expect(x.run).not.toHaveBeenCalled();
    }
  });
  it("small pack: the front photo finds the bigger pack first; with none, nothing is made up", async () => {
    const front = { brand: "Britannia", name: "Bourbon", flavour: null };
    const { deps: d, run } = deps({ findPacks: async () => [bigPack()] });
    expect(await resolveProduct({ barcode: NEW, front }, d)).toMatchObject({ next: "none", payload: { product_name: "Bourbon", confidence_badge: "estimated", allergens_checked: false }, merged: { fromPack: "60 g" } });
    expect(await resolveProduct({ barcode: NEW, front }, deps().deps)).toMatchObject({ next: "capture_label", merged: null });
    expect(run).not.toHaveBeenCalled();
  });
  it("a barcode alone never borrows from another pack", async () => {
    const findPacks = vi.fn(async () => [bigPack()]);
    expect(await resolveProduct({ barcode: NEW }, deps({ findPacks }).deps)).toMatchObject({ next: "capture_label" });
    expect(findPacks).not.toHaveBeenCalled();
  });
  it("a source that is down says so, and the label photo is still offered", async () => {
    expect(await resolveProduct({ barcode: CODE }, deps({ discover: sources(async () => ({ kind: "unavailable" })) }).deps)).toMatchObject({ next: "capture_label", retry: true });
  });
  it("a wrong digit asks to check the number; a doubtful match asks the user first", async () => {
    expect(await resolveProduct({ barcode: "8901063139375" }, deps().deps)).toMatchObject({ next: "check_barcode" });
    const foreign = record() as Extract<Off, { kind: "ok" }>;
    foreign.identity = { ...foreign.identity!, market: "OTHER", countriesTags: ["en:france"] };
    expect(await resolveProduct({ barcode: CODE }, deps({ discover: sources(async () => foreign) }).deps)).toMatchObject({ next: "confirm_product", payload: null });
  });
});
