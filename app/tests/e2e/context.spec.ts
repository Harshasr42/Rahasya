// @journey — product, family-member and portion context survives moving between the Phase 2 screens.
import { expect, test, type Page } from "@playwright/test";
import { addToLog, makePhoto, openSampleBoost, productName, watchErrors } from "./helpers";

async function addMember(page: Page, name: string, self = false) {
  await page.goto("/family");
  await page.getByRole("button", { name: /Add a family member|^Add$/ }).first().click();
  const sheet = page.getByRole("dialog");
  await sheet.getByLabel("Name or nickname").fill(name);
  if (self) await sheet.getByLabel("This is me").check();
  else await sheet.getByRole("checkbox", { name: /agreed to have their name/ }).check();
  await sheet.getByRole("button", { name: "Save" }).click();
  await expect(sheet).toHaveCount(0);
}

const nav = (page: Page, name: string) => page.getByRole("navigation", { name: "Primary navigation" }).getByRole("link", { name }).click();

async function sampleLabel(page: Page) {
  await page.goto("/scan?fixture=clear");
  const [fc] = await Promise.all([page.waitForEvent("filechooser"), page.getByRole("button", { name: /Upload from Gallery/ }).click()]);
  await fc.setFiles(await makePhoto(page));
  await page.getByRole("button", { name: "Extract Nutrition Information" }).click();
  await expect(page.getByRole("heading", { name: "Extracted nutrition" })).toBeVisible();
}

test.describe("@journey Context", () => {
  test("CX-01 the portion chosen on Calculate Portion is the one Home shows; 0 can't be logged", async ({ page }) => {
    await openSampleBoost(page);
    await page.getByRole("button", { name: /Half packet/ }).click();
    const sugar = (await page.locator('[data-nutrient="total_sugars"] .tabular-nums').first().innerText()).trim();
    await nav(page, "Home");
    await expect(page.locator("section[aria-labelledby=insight-heading]")).toContainText(sugar);
    await page.goBack();
    await page.getByRole("textbox", { name: /Portion size/ }).fill("0");
    await expect(page.getByRole("button", { name: "Add to Food Log" })).toBeDisabled();
  });

  test("CX-02 a fifth family member can be chosen and logged for", async ({ page }) => {
    await addMember(page, "Asha", true);
    for (const name of ["Bina", "Chetan", "Devi", "Esha"]) await addMember(page, name);
    await openSampleBoost(page);
    await addToLog(page, "Esha");
  });

  test("CX-03 going back from Review Details or Review Label keeps the current product", async ({ page }) => {
    const errors = watchErrors(page);
    await sampleLabel(page);
    const rows = await page.locator("[data-nutrient]").count();
    await page.locator("header").getByRole("link", { name: "Home" }).click();
    await expect(page.locator("section[aria-labelledby=insight-heading]")).toBeVisible();
    await page.goto("/scan?fixture=clear&review=1");
    await expect(page.locator("[data-nutrient]")).toHaveCount(rows);

    // Confirm, then start a new capture and back out of it: the confirmed product is still there.
    await page.getByRole("button", { name: "Confirm Nutrition Details" }).click();
    await expect(page.getByText("Nutrition details confirmed")).toBeVisible();
    await page.getByRole("link", { name: "Open Portion Calculator" }).click();
    const name = await productName(page).innerText();
    await page.goto("/scan?fixture=clear");
    const [fc] = await Promise.all([page.waitForEvent("filechooser"), page.getByRole("button", { name: /Upload from Gallery/ }).click()]);
    await fc.setFiles(await makePhoto(page));
    await page.locator("header").getByRole("link", { name: "Scan" }).click();
    await nav(page, "Home");
    await page.getByRole("link", { name: "Calculate portion" }).click();
    await expect(productName(page)).toHaveText(name);
    expect(errors).toEqual([]);
  });

  test("CX-04 Save Calculation works for a typed product and reopens with its portion", async ({ page }) => {
    // A device-only typed product, exactly as ScanScreen stores one when there is no server session.
    await page.goto("/");
    await page.evaluate(() => {
      const id = "local:123e4567-e89b-42d3-a456-426614174000";
      const rec = { nutrientId: "total_sugars", printedName: "Sugars", declaredValue: "10", declaredUnit: "g", basis: "per_100g", servingQty: "30", servingUnit: "g", netQty: null, netUnit: null, piecesPerServing: null, pieceWeight: null, normalised: null, source: "user_entry", extractionState: "user_confirmed", evidenceStatus: "user_confirmed_against_package", unavailableReason: null, productId: id, variantId: id, capturedAt: "2026-12-09T00:00:00.000Z" };
      sessionStorage.setItem("rahasya.state.v1", JSON.stringify({ mode: { kind: "live" }, scan: { scanId: id, product: { name: "Homemade Mix", brand: null, variant: null, netQty: null, netUnit: null, servingQty: "30", servingUnit: "g", piecesPerServing: null, fssaiLicence: null, dataSource: "manual" }, nutrients: [rec] } }));
    });
    await page.goto("/product");
    await page.getByRole("button", { name: "60 g" }).click();
    await page.getByRole("button", { name: "Save Calculation" }).click();
    await expect(page.getByText("Calculation saved")).toBeVisible();
    await page.evaluate(() => sessionStorage.clear());
    await page.goto("/saved");
    await page.locator("section", { has: page.getByRole("heading", { name: "Starred" }) }).getByRole("link", { name: /Homemade Mix/ }).click();
    await expect(productName(page)).toHaveText("Homemade Mix");
    await expect(page.getByRole("button", { name: "60 g" })).toHaveAttribute("aria-pressed", "true");
  });
});
