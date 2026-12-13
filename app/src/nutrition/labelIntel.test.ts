import { describe, expect, it } from "vitest";
import { allergenAlerts, decodeIngredients, dietAlert, splitIngredients, teaspoons } from "./labelIntel";

const BISCUIT =
  "Ingredients: Refined wheat flour (maida) (62%), sugar, edible vegetable oil (palm), invert sugar syrup, milk solids (2%), raising agents (503(ii), 500(ii)), salt, emulsifiers (322, 471), dough conditioner (223). May contain peanut and sesame.";

const state = (r: ReturnType<typeof allergenAlerts>, id: string) => r.find((x) => x.id === id)!;

describe("allergen alerts — exactly four states, never 'safe'", () => {
  const r = allergenAlerts({ ingredients: BISCUIT });
  it("declared present from the ingredient words", () => {
    expect(state(r, "wheat_gluten")).toMatchObject({ state: "present" });
    expect(state(r, "milk").evidence).toContain("milk solids");
  });
  it("sulphite from its INS number", () => expect(state(r, "sulphite")).toEqual({ id: "sulphite", state: "present", evidence: ["INS 223"] }));
  it("may contain from the statement", () => {
    expect(state(r, "peanut").state).toBe("may_contain");
    expect(state(r, "sesame").state).toBe("may_contain");
  });
  it("not found only when there is an ingredient list", () => expect(state(r, "fish").state).toBe("not_found"));
  it("no ingredient list → insufficient, never not_found", () => {
    for (const x of allergenAlerts({ ingredients: "" })) expect(x.state).toBe("insufficient");
    for (const x of allergenAlerts({ ingredients: null, allergenTags: [] })) expect(x.state).toBe("insufficient");
  });
  it("source tags count as declared, traces as may contain", () => {
    const t = allergenAlerts({ ingredients: null, allergenTags: ["en:milk"], tracesTags: ["en:nuts"] });
    expect(state(t, "milk").state).toBe("present");
    expect(state(t, "tree_nut").state).toBe("may_contain");
    expect(state(t, "egg").state).toBe("insufficient");
  });
  it("whole words only ('buttermilk' style false hits avoided: 'peanut' not in 'peanutty')", () => {
    expect(state(allergenAlerts({ ingredients: "Rice, peanutty flavour" }), "peanut").state).toBe("not_found");
  });
  it("non-dairy phrases are not milk; peanut butter is still peanut; buttermilk is milk", () => {
    const r2 = allergenAlerts({ ingredients: "Sugar, cocoa butter, coconut milk powder, peanut butter" });
    expect(state(r2, "milk").state).toBe("not_found");
    expect(state(r2, "peanut").state).toBe("present");
    expect(state(allergenAlerts({ ingredients: "Rice, buttermilk powder" }), "milk").state).toBe("present");
    expect(dietAlert("vegan", "Cocoa butter, sugar, coconut milk").state).toBe("not_found");
  });
  it("only the four state words exist", () => {
    const states = new Set(allergenAlerts({ ingredients: BISCUIT }).map((x) => x.state));
    for (const s of states) expect(["present", "may_contain", "not_found", "insufficient"]).toContain(s);
  });
});

describe("diet alerts", () => {
  it("Jain: onion is listed → present", () => expect(dietAlert("jain", "Potato, onion powder, salt")).toMatchObject({ state: "present", evidence: ["onion", "potato"] }));
  it("veg: gelatin → present; plain list → not_found; nothing → insufficient", () => {
    expect(dietAlert("veg", "Sugar, gelatin").state).toBe("present");
    expect(dietAlert("veg", "Sugar, rice").state).toBe("not_found");
    expect(dietAlert("veg", null).state).toBe("insufficient");
  });
  it("vegan: may contain milk → may_contain", () => expect(dietAlert("vegan", "Cocoa, sugar. May contain milk.").state).toBe("may_contain"));
});

describe("ingredient decoder", () => {
  const d = decodeIngredients(BISCUIT)!;
  it("keeps bracketed sub-lists with their item", () => {
    expect(splitIngredients("A (b, c), d")).toEqual(["A (b, c)", "d"]);
  });
  it("decodes every INS number with a plain function", () => {
    const ins = d.lines.filter((l) => l.ins).map((l) => [l.ins, l.fn]);
    expect(ins).toEqual([
      ["503", "raising agent"],
      ["500", "raising agent / acidity regulator"],
      ["322", "emulsifier"],
      ["471", "emulsifier"],
      ["223", "preservative / antioxidant"],
    ]);
  });
  it("counts distinct sugar names (longest match)", () => expect(d.sugarNames).toEqual(["sugar", "invert sugar"]));
  it("percentages are not read as INS numbers", () => expect(decodeIngredients("Milk solids (100%)")!.lines[0].ins).toBeNull());
  it("no harm words in any function line", () => {
    for (const l of d.lines) expect(l.fn ?? "").not.toMatch(/harm|toxic|danger|unsafe|bad|safe/i);
  });
  it("E-numbers and 'INS' prefixes", () => {
    expect(decodeIngredients("Colour (E102), INS 330")!.lines.map((l) => l.ins)).toEqual(["102", "330"]);
  });
  it("nothing to decode → null", () => expect(decodeIngredients("  ")).toBeNull());
});

describe("teaspoons ≈ total sugar ÷ 4 g", () => {
  it.each([
    ["35", "9"],
    ["10", "2.5"],
    ["4", "1"],
    ["0.5", "less than ½"],
    ["0", "0"],
  ])("%s g → %s tsp", (g, tsp) => expect(teaspoons(g)).toBe(tsp));
  it("missing or invalid → null (never 0)", () => {
    expect(teaspoons(null)).toBeNull();
    expect(teaspoons("")).toBeNull();
    expect(teaspoons("abc")).toBeNull();
    expect(teaspoons("-1")).toBeNull();
  });
});
