import { describe, expect, it } from "vitest";
import { billFacts, factLine, type BillFact } from "./billFacts";
import { templateSummary, validateInsights } from "./billInsights";
import { mapProductV36 } from "@/lib/off/mapper";
import boost from "@/lib/__fixtures__/off-v3.6-product-boost.json";
import dairy from "@/lib/__fixtures__/off-v3.6-product-dairymilk.json";
import type { Line } from "./basket";

function line(raw: { body: unknown }, barcode: string, qty: number, name: string): Line {
  const m = mapProductV36(raw.body, "2026-12-05T00:00:00Z");
  if (m.kind === "unrecognised_schema" || !m.data) throw new Error("fixture");
  return {
    id: barcode, barcode, qty, manualPricePaise: null,
    item: { barcode, name, category: "x", pricePaise: 1000 },
    lookup: { k: "nutrition", product: { ...m.data.product, name: m.data.product.name ?? name, brand: m.data.product.brand ?? null }, nutrients: m.data.nutrients, missing: m.data.missingEssentials, source: "open_food_facts" },
  };
}
const lines: Line[] = [
  line(boost as { body: unknown }, "8909106018327", 2, "Boost"),
  { ...line(boost as { body: unknown }, "8909106018334", 1, "Boost"), lookup: { ...(line(boost as { body: unknown }, "8909106018334", 1, "Boost").lookup as Extract<Line["lookup"], { k: "nutrition" }>), product: { ...(line(boost as { body: unknown }, "8909106018334", 1, "Boost").lookup as Extract<Line["lookup"], { k: "nutrition" }>).product, name: "Boost Sachet", brand: "Boost" } } },
  line(dairy as { body: unknown }, "7622202818332", 1, "Dairy Milk"),
  { id: "x", barcode: "8902579000738", qty: 1, manualPricePaise: null, item: { barcode: "8902579000738", name: "Frooti", category: "x", pricePaise: 1000 }, lookup: { k: "unidentified" } },
];
const facts = billFacts(lines);
const get = (pred: (f: BillFact) => boolean) => facts.find(pred)!;
const sugar = facts.filter((f): f is Extract<BillFact, { kind: "item_amount" }> => f.kind === "item_amount" && f.nutrientId === "total_sugars");
const top = sugar.reduce((a, b) => (Number(b.value) > Number(a.value) ? b : a));
const low = sugar.find((f) => f !== top)!;
const missing = get((f) => f.kind === "missing" && f.nutrientId === null) as Extract<BillFact, { kind: "missing" }>;

describe("billFacts (deterministic)", () => {
  it("item amounts are per pack × quantity, with ids", () => {
    expect(sugar.length).toBe(2); // Dairy Milk's record has no pack size, so its per-pack amount is missing (never guessed)
    expect(sugar.every((f) => /^f\d+$/.test(f.id))).toBe(true);
    expect(sugar.find((f) => f.item.includes("Boost"))!.qty).toBe(2);
  });
  it("an unidentified item becomes a 'missing' fact and makes totals partial", () => {
    expect(missing).toMatchObject({ kind: "missing", item: "Frooti" });
    expect(get((f) => f.kind === "basket_total" && f.nutrientId === "total_sugars")).toMatchObject({ knownItems: 2, missingItems: 2 });
    expect(facts).toContainEqual(expect.objectContaining({ kind: "missing", nutrientId: "total_sugars", item: expect.stringMatching(/Dairy Milk|Name|7622202818332/) }));
  });
  it("fact lines carry no prices or customer data", () => {
    expect(facts.map(factLine).join("\n")).not.toMatch(/₹|\+91|price/i);
  });
});

const good = (text: string, kind: string, ids: string[]) => ({ kind, text_en: text, text_kn: null, fact_ids: ids });

describe("validateInsights — the AI can't invent", () => {
  it("a 'Kannada' field that is not Kannada script is dropped (English copy), real Kannada kept", () => {
    const en = `Most sugar comes from ${top.item}: ${top.display}.`;
    const s = validateInsights({ insights: [{ ...good(en, "top_sugar_source", [top.id]), text_kn: en }, { ...good(`${missing.item} has no nutrition data.`, "missing_data", [missing.id]), text_kn: "ಮಾಹಿತಿ ಇಲ್ಲ" }] }, facts);
    expect(s.insights.map((i) => i.text_kn)).toEqual([null, "ಮಾಹಿತಿ ಇಲ್ಲ"]);
  });
  it("valid insights are kept (≥ 2 → AI summary)", () => {
    const s = validateInsights({ insights: [good(`Most sugar comes from ${top.item}: ${top.display}.`, "top_sugar_source", [top.id]), good(`${missing.item} has no nutrition data.`, "missing_data", [missing.id])] }, facts);
    expect(s.source).toBe("ai");
    expect(s.insights).toHaveLength(2);
  });
  it("an invented number is dropped", () => {
    const s = validateInsights({ insights: [good(`Most sugar comes from ${top.item}: 99 g.`, "top_sugar_source", [top.id]), good(`${missing.item} has no nutrition data.`, "missing_data", [missing.id])] }, facts);
    expect(s.dropped).toContainEqual({ kind: "top_sugar_source", reason: "invented_number" });
    expect(s.source).toBe("template");
  });
  it("'top sugar source' must really be the highest", () => {
    const s = validateInsights({ insights: [good(`Most sugar comes from ${low.item}.`, "top_sugar_source", [low.id])] }, facts);
    expect(s.dropped).toContainEqual({ kind: "top_sugar_source", reason: "kind_mismatch" });
  });
  it("an unknown fact id is dropped", () => {
    expect(validateInsights({ insights: [good("Something.", "missing_data", ["f999"])] }, facts).dropped[0].reason).toBe("unknown_fact");
  });
  it("naming an item that isn't in the cited facts is dropped", () => {
    const s = validateInsights({ insights: [good(`${missing.item} and ${top.item} have no data.`, "missing_data", [missing.id])] }, facts);
    expect(s.dropped[0].reason).toBe("unsupported_name");
  });
  it("Kannada digits are checked too", () => {
    const s = validateInsights({ insights: [{ ...good(`${missing.item} has no data.`, "missing_data", [missing.id]), text_kn: "೯೯ ಗ್ರಾಂ" }] }, facts);
    expect(s.dropped[0].reason).toBe("invented_number");
  });
  it("invalid JSON shape → template, labelled", () => {
    const s = validateInsights({ nope: true }, facts);
    expect([s.source, s.templateReason]).toEqual(["template", "too_few_valid"]);
  });
  it("template names the real top sources and the missing count", () => {
    const s = templateSummary(facts, "ai_unavailable");
    expect(s.insights.find((i) => i.kind === "top_sugar_source")!.text_en).toContain(top.item);
    expect(s.insights.find((i) => i.kind === "missing_data")!.text_en).toContain("1 item(s)");
  });
});
