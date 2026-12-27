// @retail @billphoto — a shop bill photo → checked lines → ₹ total → name match (or honest "scan its barcode") →
// summary. The AI answer is the REAL Happy Home Supermarket invoice's lines, replayed through the project's own
// validator (no paid call); sample mode for lookups.
import { test, expect } from "@playwright/test";
import { expectNoOverflow, watchErrors } from "./helpers";
import { validateBillExtraction } from "../../src/retail/billExtraction";

const happyHome = { items: [{ name: "DARK FANTASY CHOCO", qty: "1.00", unit_price: "35.00", amount: "35.00" }, { name: "SANDWICH CHEESE", qty: "1.00", unit_price: "265.00", amount: "265.00" }], total: "300.00" };
const BAD = /undefined|NaN|\[object|bill-\d/;

test("@retail @billphoto bill photo → review → ₹300 bill; unmatched names ask for a barcode; linking one gets nutrition", async ({ page }) => {
  const errors = watchErrors(page);
  let uploads = 0;
  await page.route("**/api/ai/bill-extract", async (r) => {
    uploads++;
    await r.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ ...validateBillExtraction(happyHome), model: "stub" }) });
  });
  await page.goto("/retail?fixture=retail");
  await page.getByRole("button", { name: "See summary" }).click();
  await page.getByLabel("Bill photo file").setInputFiles({ name: "bill.jpg", mimeType: "image/jpeg", buffer: Buffer.from([0xff, 0xd8, 0xff]) });

  const review = page.getByRole("region", { name: "Check the items read from the bill" });
  await expect(review).toBeVisible();
  expect(uploads).toBe(1);
  await expect(review.getByLabel("Item").first()).toHaveValue("DARK FANTASY CHOCO");
  await expect(review).toContainText("Lines add up to the printed total of ₹300.00.");
  await expectNoOverflow(page);
  await review.getByRole("button", { name: "Add 2 item(s) to the bill" }).click();

  await expect(page.getByText("Couldn't identify this item from the bill.", { exact: false })).toHaveCount(2);

  // A wrong code is explained next to the line; the camera sheet opens and closes (no camera in CI → honest message).
  await page.getByLabel("Barcode for SANDWICH CHEESE").fill("12345");
  await page.getByRole("button", { name: "Use barcode" }).last().click();
  await expect(page.getByRole("alert").filter({ hasText: /barcode/i }).first()).toBeVisible();
  await page.getByRole("button", { name: "Scan with camera" }).last().click();
  await expect(page.getByRole("dialog", { name: "Scan the barcode" })).toBeVisible();
  // The sheet sits above the bill: nothing from the page may be painted on top of it.
  const onTop = await page.getByRole("dialog").evaluate((d) => {
    const r = d.firstElementChild!.getBoundingClientRect();
    return [[0.5, 0.2], [0.5, 0.5], [0.2, 0.8]].every(([x, y]) => d.contains(document.elementFromPoint(r.left + r.width * x, r.top + r.height * y)));
  });
  expect(onTop).toBe(true);
  await page.getByRole("dialog").getByRole("button", { name: "Cancel" }).last().click();
  await expect(page.getByRole("dialog")).toHaveCount(0);

  // The cashier scans the real barcode for one line: the bill's name and price stay, nutrition is looked up.
  await page.getByLabel("Barcode for DARK FANTASY CHOCO").fill("8909106018327");
  await page.getByRole("button", { name: "Use barcode" }).first().click();
  await expect(page.getByText("Nutrition available").first()).toBeVisible();
  await page.getByRole("button", { name: "Back to bill" }).click();
  const bill = page.getByRole("list", { name: "This bill" });
  await expect(bill.getByText("from bill")).toHaveCount(2);
  await expect(bill.getByRole("button", { name: /now ₹35\.00/ })).toBeVisible();
  await expect(page.locator("[data-payable]")).toHaveText("₹300.00");
  await page.getByRole("button", { name: "See summary" }).click();
  await expect(page.getByText("SANDWICH CHEESE").first()).toBeVisible();
  await expect(page.locator("main")).not.toContainText(BAD);
  await expectNoOverflow(page);
  expect(errors).toEqual([]);
});

test("@retail @billphoto a bill whose lines don't add up is flagged, and nothing is added until Add", async ({ page }) => {
  await page.route("**/api/ai/bill-extract", (r) =>
    r.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(validateBillExtraction({ items: [{ name: "BREAD", qty: "2", unit_price: "40", amount: "90" }], total: "95" })) }),
  );
  await page.goto("/retail?fixture=retail");
  await page.getByRole("button", { name: "See summary" }).click();
  await page.getByLabel("Bill photo file").setInputFiles({ name: "bill.jpg", mimeType: "image/jpeg", buffer: Buffer.from([0xff, 0xd8, 0xff]) });
  await expect(page.getByText("Quantity × price does not match the printed amount")).toBeVisible();
  await expect(page.getByText("Lines add up to ₹80.00, but the bill says ₹95.00.")).toBeVisible();
  await page.getByRole("button", { name: "Cancel" }).click();
  await page.getByRole("button", { name: "Back to bill" }).click();
  await expect(page.getByText("from bill")).toHaveCount(0);
});
