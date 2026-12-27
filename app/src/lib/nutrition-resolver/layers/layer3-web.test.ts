// Web layer without any network or AI: only numbers that stand in a real quote about this product survive.
import { describe, expect, it, vi } from "vitest";
import { braveSearch, pageMatches, searchWeb, webQuery, type AskAi, type WebPage } from "./layer3-web";

const Q = { barcode: "8902579000738", brand: "Parle", name: "Frooti" };
const PAGE: WebPage = { title: "Parle Frooti Mango Drink 160 ml", url: "https://shop.example/frooti", text: "Nutrition per 100 ml: Energy 62 kcal, Carbohydrate 15.4 g, Total Sugars 14.8 g, Protein 0 g. Ingredients: Water, mango pulp, sugar, acidity regulator (330)." };
type V = { page?: number; nutrient: string; value: string; unit?: string; basis?: string; quote: string };
const ai = (values: V[], ingredients: unknown = null): AskAi => (async (o: Parameters<AskAi>[0]) => ({ ok: true, output: o.shape.parse({ values: values.map((v) => ({ page: 0, unit: "g", basis: "per_100ml", ...v })), ingredients }) })) as AskAi;
const run = (values: V[], pages: WebPage[] | null = [PAGE], ing?: unknown) => searchWeb(Q, { search: async () => pages, ask: ai(values, ing) });
const sugar: V = { nutrient: "total_sugars", value: "14.8", quote: "Total Sugars 14.8 g" };
const energy: V = { nutrient: "energy", value: "62", unit: "kcal", quote: "Energy 62 kcal" };

describe("searchWeb", () => {
  it("keeps quoted values with their link, labelled as a web listing", async () => {
    const r = await run([energy, sugar], [PAGE], { page: 0, text: "Water, mango pulp, sugar, acidity regulator (330)" });
    expect(r).toMatchObject({ kind: "found", layer: { layer: 3, origin: "web", ingredients: "Water, mango pulp, sugar, acidity regulator (330)", links: [{ url: PAGE.url }] } });
    if (r.kind === "found") expect(r.layer.nutrients.map((n) => [n.nutrientId, n.declaredValue, n.source, n.evidenceStatus])).toEqual([["energy", "62", "web", "web_listing"], ["total_sugars", "14.8", "web", "web_listing"]]);
  });
  it.each<[string, V]>([
    ["a quote that is not on the page", { ...sugar, quote: "Total Sugars 14.8 g per serve" }],
    ["a number that is not in its quote", { ...sugar, value: "4.8" }],
    ["a quote about another nutrient", { ...sugar, nutrient: "sodium", unit: "mg" }],
    ["total sugar passed off as added sugar", { ...sugar, nutrient: "added_sugars" }],
    ["a basis the page does not state", { ...sugar, basis: "per_100g" }],
    ["a page that does not exist", { ...sugar, page: 7 }],
  ])("drops %s", async (_n, v) => expect(await run([v])).toEqual({ kind: "nothing" }));
  it("two pages that disagree cancel the value", async () => {
    const other = { ...PAGE, url: "https://b.example", text: PAGE.text.replace("14.8", "9.1") };
    const r = await run([energy, sugar, { ...sugar, page: 1, value: "9.1", quote: "Total Sugars 9.1 g" }], [PAGE, other]);
    expect(r.kind === "found" && r.layer.nutrients.map((n) => n.nutrientId)).toEqual(["energy"]);
  });
  it("an ingredient list the page does not print is dropped", async () => {
    const r = await run([energy], [PAGE], { page: 0, text: "Water, sugar, peanuts and more" });
    expect(r.kind === "found" && r.layer.ingredients).toBeNull();
  });
  it("other products' pages never reach the AI; a failed search is 'failed', not 'nothing'", async () => {
    const ask = vi.fn();
    expect(await searchWeb(Q, { search: async () => [{ ...PAGE, title: "Maaza Mango", text: "per 100 ml Energy 60 kcal" }], ask })).toEqual({ kind: "nothing" });
    expect(ask).not.toHaveBeenCalled();
    expect(await run([], null)).toEqual({ kind: "failed" });
  });
});

it("the query holds only the product, quotes removed", () => {
  expect(webQuery({ barcode: "8902579000738", brand: 'Par"le', name: "Frooti" })).toBe('"Par le Frooti" OR "8902579000738" nutrition facts ingredients per 100g');
  expect(webQuery({ barcode: null, brand: null, name: null })).toBeNull();
});
it("a page matches by barcode or by every word of the name, never by the brand alone", () => {
  expect(pageMatches({ ...Q, name: "Frooti Guava" }, { ...PAGE, text: "x" })).toBe(false);
  expect(pageMatches({ ...Q, name: null }, { ...PAGE, text: "x" })).toBe(false);
  expect(pageMatches({ ...Q, name: null }, { ...PAGE, text: "EAN 8902579000738" })).toBe(true);
});
it("Brave: sends the key as a header, strips markup, and any failure is null", async () => {
  const f = vi.fn(async () => Response.json({ web: { results: [{ title: "<b>A</b>", url: "https://a.example", description: "x &amp; y", extra_snippets: ["z"] }, { title: "B", url: "http://plain.example" }] } }));
  expect(await braveSearch("k", f as never)("q")).toEqual([{ title: "A", url: "https://a.example", text: "x & y … z" }]);
  const [url, init] = f.mock.calls[0] as unknown as [string, RequestInit];
  expect(url).toContain("country=IN");
  expect(url).not.toContain("k=");
  expect((init.headers as Record<string, string>)["X-Subscription-Token"]).toBe("k");
  expect(await braveSearch("k", (async () => new Response("", { status: 429 })) as never)("q")).toBeNull();
  expect(await braveSearch("k", (async () => { throw new Error("offline"); }) as never)("q")).toBeNull();
});
