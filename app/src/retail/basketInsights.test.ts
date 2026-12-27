import { describe, expect, it } from "vitest";
import { familyCheck } from "@/family/basketFit";
import { basketInsights, swapsFor } from "./basketInsights";
import { CardBodyZ, type BasketItem, type CardBody } from "./billCard";

const item = (name: string, o: Partial<BasketItem> = {}): BasketItem => ({ name, qty: 1, ref: null, code: null, ing: null, amounts: {}, ...o });
const fact = (id: string, name: string, nutrientId: "total_sugars" | "sodium", value: string) => ({ id, kind: "item_amount" as const, item: name, nutrientId, value, unit: nutrientId === "sodium" ? ("mg" as const) : ("g" as const), display: `${value} ${nutrientId === "sodium" ? "mg" : "g"}`, qty: 1 });
const card = (basket: BasketItem[], facts: CardBody["facts"]): CardBody => ({ store: "Demo", facts, basket });

describe("basket insights", () => {
  it("counts balance by quantity and names the top 2 sugar / sodium sources", () => {
    const c = card(
      [item("Toor dal", { qty: 2, kind: "staple" }), item("Cadbury Dairy Milk", { qty: 3, kind: "treat" }), item("Sauce", { kind: "other" }), item("No category", { kind: null })],
      [fact("f1", "Cadbury Dairy Milk", "total_sugars", "24"), fact("f2", "Boost", "total_sugars", "9"), fact("f3", "Frooti", "total_sugars", "30"), fact("f4", "Bourbon", "sodium", "120")],
    );
    const t = basketInsights(c);
    expect(t.balance).toEqual({ staple: 2, treat: 3, other: 1 });
    expect(t.topSugar.map((x) => x.item)).toEqual(["Frooti", "Cadbury Dairy Milk"]);
    expect(t.topSodium.map((x) => x.item)).toEqual(["Bourbon"]);
  });
  it("is empty-safe with no basket or no facts of a kind", () => {
    const t = basketInsights({ store: "x", facts: [{ id: "f1", kind: "missing" }] });
    expect(t).toEqual({ balance: null, notChecked: [], topSugar: [], topSodium: [] });
  });
  it("family check runs the F1 rules per member: allergen → avoid, no ingredients → check", () => {
    const m = { id: "m1", name: "Asha", ageBand: "adult", diet: "unspecified", allergens: ["peanut"], references: [], age: 34 } as never;
    const rows = familyCheck([item("Peanut chikki", { ing: "Jaggery, Peanuts (60%)" }), item("Plain rice", { ing: "Rice" }), item("Unknown snack")], [m]);
    expect(rows).toHaveLength(1);
    expect(rows[0].avoid.map((x) => x.name)).toEqual(["Peanut chikki"]);
    expect(rows[0].check.map((x) => x.name)).toEqual(["Unknown snack"]);
    expect(rows[0].fits).toBe(1);
  });
  it("no swaps without a catalogue record for the top sugar item", () => {
    const c = card([item("Frooti")], [fact("f1", "Frooti", "total_sugars", "30")]);
    expect(swapsFor(c, [])).toEqual([]);
  });
  it("the share payload schema accepts the basket and rejects a stray phone number field value", () => {
    expect(CardBodyZ.safeParse(card([item("Dal")], [fact("f1", "Dal", "total_sugars", "1")])).success).toBe(true);
    expect(CardBodyZ.safeParse(card([item("Dal", { code: "98765 43210" })], [fact("f1", "Dal", "total_sugars", "1")])).success).toBe(false);
  });
});
