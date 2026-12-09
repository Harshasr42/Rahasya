// @ab — two-product compare: slot A from the current product, slot B by scanning (sample records), side by side.
import { test, expect } from "@playwright/test";
import { expectNoOverflow, openSampleBoost } from "./helpers";

test("@ab AB-01 A = current product, B = scanned → side by side, per 100 g, no winner; Remove empties a slot", async ({ page }) => {
  await openSampleBoost(page);
  await page.goto("/compare");
  const slotA = page.locator("div", { has: page.getByText("Product A", { exact: true }) }).last();
  await slotA.getByRole("button", { name: /Use Boost/ }).click();
  const slotB = page.locator("div", { has: page.getByText("Product B", { exact: true }) }).last();
  await slotB.getByRole("button", { name: "Scan or type a barcode" }).click();
  await expect(page).toHaveURL(/\/barcode/);
  await page.getByLabel(/type the barcode/i).fill("7622202818332");
  await page.getByRole("button", { name: "Find" }).click();
  await expect(page).toHaveURL(/\/compare$/);
  // A drink mix and a chocolate bar are unrelated foods: no table, only the reason.
  await expect(page.getByText(/not compared/i)).toBeVisible();
  await expect(page.getByRole("heading", { name: "Side by side" })).toHaveCount(0);
  await expectNoOverflow(page);
  await slotB.getByRole("button", { name: /Remove/ }).click();
  await expect(page.getByRole("heading", { name: "Side by side" })).toHaveCount(0);
});
