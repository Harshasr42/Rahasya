// @fit — "Who is this for?" card (F1 + F3 wording). Sample Boost has no ingredient list, so the rows here come from
// limits and "nothing found"; the allergen, diet and child-flag rules are covered by src/family/productFit.test.ts.
import { test, expect } from "@playwright/test";
import { addMember, addToLog, expectNoOverflow, openSampleBoost, watchErrors } from "./helpers";

test.describe("@fit", () => {
  test("FT-01 no family members → no card", async ({ page }) => {
    await openSampleBoost(page);
    await expect(page.getByTestId("fit-card")).toHaveCount(0);
  });

  test("FT-02 one row per member, one state word each, never 'safe'", async ({ page }) => {
    const errors = watchErrors(page);
    await addMember(page, "Asha", { self: true, age: "34" });
    await addMember(page, "Chinnu", { age: "6" });
    await openSampleBoost(page);
    const card = page.getByTestId("fit-card");
    await expect(card.getByRole("heading", { name: "Who is this for?" })).toBeVisible();
    await expect(card.locator("[data-fit]")).toHaveCount(2);
    // The chip also holds the icon's ligature text, so match the word, not the whole chip.
    for (const row of await card.locator("[data-fit]").all()) {
      const state = await row.getAttribute("data-fit");
      expect(state).toMatch(/^(avoid|check|fits)$/);
      await expect(row).toContainText({ avoid: "Avoid", check: "Check", fits: "Fits" }[state as "avoid" | "check" | "fits"]);
    }
    // A 6-year-old gets no adult WHO limit, so nothing applies: the wording is "nothing found", never "safe".
    await expect(card.locator("[data-fit]").filter({ hasText: "Chinnu" })).toContainText("Nothing found in the label information.");
    await expect(card).not.toContainText(/\bsafe\b/i);
    await expect(card).toContainText("Not medical advice.");
    await expectNoOverflow(page);
    expect(errors).toEqual([]);
  });

  test("FT-T6 trust line at the top of the product card: identity · basis · checks", async ({ page }) => {
    const errors = watchErrors(page);
    await openSampleBoost(page);
    const line = page.locator("[data-trust-line]");
    await expect(line).toHaveCount(1);
    await expect(line).toContainText(/Barcode match|You confirmed this product|Product not confirmed/);
    await expect(line).toContainText(/Values from|Values agreed|Values shared|No values yet/);
    await expect(line).toContainText(/\d+ checks passed, \d+ to check|No checks could run/);
    await expect(line).not.toContainText(/verified|\bsafe\b/i);
    await expectNoOverflow(page);
    expect(errors).toEqual([]);
  });

  test("FT-03 own sodium limit → Check with portion vs own limit; after logging, today + portion", async ({ page }) => {
    await addMember(page, "Ravi", { self: true, sodiumMg: "1" });
    await openSampleBoost(page);
    const row = page.getByTestId("fit-card").locator("[data-fit]").filter({ hasText: "Ravi" });
    await expect(row).toHaveAttribute("data-fit", "check");
    await expect(row).toContainText(/Sodium: this portion .* is over 1 mg a day \(own limit\)/);
    await addToLog(page, "Ravi");
    await openSampleBoost(page);
    await expect(page.getByTestId("fit-card").locator("[data-fit]").filter({ hasText: "Ravi" })).toContainText(/today \+ .* = .*, over 1 mg a day \(own limit\)/);
  });
});
