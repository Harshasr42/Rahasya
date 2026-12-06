// @identity — a product's name must be the same on every screen, and the data basis must be honest.
// Live mode with recorded real OFF records (Dairy Milk has NO product_name/brands in OFF; Boost is complete).
import { test, expect, type Page } from "@playwright/test";
import { expectNoOverflow, watchErrors } from "./helpers";
import { LIVE } from "./stubs";
import { sampleCompare } from "../../src/fixtures/sampleCompare";
import type { ProductInfo } from "../../src/contracts";
import type { NutrientRecord } from "../../src/types/nutrition";
import type { Goal } from "../../src/nutrition/alternatives";

const BAD = /undefined|NaN|\[object|\bnull\b/;
let posted: { barcode: string; original?: { name: string | null; brand: string | null; variant: string | null } } | null = null;

async function stub(page: Page) {
  posted = null;
  await page.route("**/api/products/barcode/**", (r) => {
    const code = r.request().url().split("/").pop()!.split("?")[0];
    const b = LIVE[code];
    return b ? r.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(b) }) : r.fulfill({ status: 404, contentType: "application/json", body: JSON.stringify({ error: { code: "not_found" }, discovery: { storeInternal: false } }) });
  });
  await page.route("**/api/products/compare", async (r) => {
    posted = r.request().postDataJSON();
    const { barcode, goal } = posted as unknown as { barcode: string; goal: Goal };
    const b = LIVE[barcode] as { product: ProductInfo; nutrients: NutrientRecord[] };
    await r.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(await sampleCompare(b.product, b.nutrients, goal)) });
  });
  await page.route("**/api/ai/**", (r) => r.abort("connectionrefused"));
}
async function find(page: Page, code: string) {
  await page.goto("/barcode");
  await page.getByLabel(/type the barcode/i).fill(code);
  await page.getByRole("button", { name: "Find" }).click();
  await expect(page).toHaveURL(/\/product$/);
}

test("@identity Dairy Milk: nameless OFF record + the user's name → the name shows on Product and Compare, never 'Name not in record'", async ({ page }) => {
  const errors = watchErrors(page);
  await stub(page);
  await find(page, "7622202818332");
  await expect(page.getByRole("heading", { level: 1 })).toContainText("Name not in record");
  await page.getByRole("button", { name: /Add a name/ }).click();
  await page.locator("#user-name").fill("Dairy Milk");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(/Dairy Milk/);
  await page.goto("/compare");
  await expect(page.getByText(/Alternatives to Dairy Milk/)).toBeVisible();
  await expect(page.locator("main")).not.toContainText("Name not in record");
  await page.goto("/choose");
  await expect(page.getByText("Checking comparable products…")).toHaveCount(0, { timeout: 15_000 });
  expect(posted?.original?.name).toBe("Dairy Milk"); // the server is told who the original is
  await expect(page.locator("main")).not.toContainText("Name not in record");
  await expect(page.locator("main")).not.toContainText(BAD);
  await expectNoOverflow(page);
  expect(errors).toEqual([]);
});

test("@identity Boost: found in Open Food Facts, with the real counts and the values' source", async ({ page }) => {
  await stub(page);
  await find(page, "8909106018327");
  await page.goto("/choose");
  const basis = page.getByRole("region", { name: "What this is based on" });
  await expect(basis).toBeVisible({ timeout: 15_000 });
  await expect(basis).toContainText("Your product: found in Open Food Facts.");
  await expect(basis).toContainText("values come from Open Food Facts");
  await expect(basis).toContainText("not checked against your packet");
  await expect(basis).not.toContainText(BAD);
  await expectNoOverflow(page);
});
