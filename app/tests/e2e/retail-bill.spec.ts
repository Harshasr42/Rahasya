// @retail @billmatch — Phase R: bill photo → lines with prices and "2 × 100 g" → a SUGGESTED match shows no nutrition
// and is missing from at-a-glance, the family check and the WhatsApp text → the user taps Yes → now it appears.
// Both AI and identify routes are mocked (no paid call, no OFF traffic); the bill survives a reload in this tab.
import { test, expect } from "@playwright/test";
import { expectNoOverflow, watchErrors } from "./helpers";
import { validateBillExtraction } from "../../src/retail/billExtraction";
import { rec } from "../../src/nutrition/testkit";

const bill = {
  items: [
    { name: "BRIT MARIE GOLD", suggested_name: "Britannia Marie Gold", pack_text: "100G", qty: "2", unit_price: "30", amount: "60", is_food: true },
    { name: "SUNF DARK FANTASY", pack_text: "75G", qty: "1", unit_price: "40", amount: "40", is_food: true },
    { name: "ATTA", qty: "1", unit_price: "50", amount: "50", is_food: true },
  ],
  total: "150",
};
const catRow = (id: string, brand: string, name: string, netQty: string, sugar: string) => ({
  id, brand, name, variant: "", netQty, netUnit: "g", barcode: null, category: "Biscuits", servingQty: null, servingUnit: null, ingredients: null, allergensDeclared: null, fssaiLicence: null,
  evidenceStatus: "double_transcribed", lastVerifiedAt: "2026-12-01T00:00:00Z", recallStatus: "not_checked_by_app", isSample: false,
  nutrients: [rec({ nutrientId: "total_sugars", declaredValue: sugar, basis: "per_100g", source: "catalogue_double_transcription", productId: id }), rec({ nutrientId: "saturated_fat", declaredValue: "9", basis: "per_100g", source: "catalogue_double_transcription", productId: id })],
});
const cand = (row: ReturnType<typeof catRow>) => ({ source: "catalogue", barcode: null, catalogueId: row.id, brand: row.brand, name: row.name, variant: null, packText: `${row.netQty} g`, score: 1, catalogue: row });
const marie = catRow("marie-100", "Britannia", "Marie Gold", "100", "22");
const fantasy = catRow("fantasy-75", "Sunfeast", "Dark Fantasy", "75", "35");

test("@retail @billmatch nothing about a suggested match is used until Yes", async ({ page }) => {
  const errors = watchErrors(page);
  const identifyBodies: unknown[] = [];
  await page.route("**/api/ai/bill-extract", (r) => r.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ ...validateBillExtraction(bill), model: "stub" }) }));
  await page.route("**/api/retail/identify", async (r) => {
    identifyBodies.push(r.request().postDataJSON());
    await r.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ results: [{ status: "suggested", candidates: [cand(marie)] }, { status: "suggested", candidates: [cand(fantasy)] }, { status: "unidentified", candidates: [] }] }) });
  });
  await page.goto("/retail");
  await page.getByRole("button", { name: "See summary" }).click();
  await page.getByLabel("Bill photo file").setInputFiles({ name: "bill.jpg", mimeType: "image/jpeg", buffer: Buffer.from([0xff, 0xd8, 0xff]) });
  const review = page.getByRole("region", { name: "Check the items read from the bill" });
  await expect(review).toContainText("Our reading: Britannia Marie Gold · 2 × 100 g pack (200 g bought)");
  await expect(review).toContainText("Lines add up to the printed total of ₹150.00.");
  await review.getByRole("button", { name: "Add 3 item(s) to the bill" }).click();

  // Only names (and the printed pack / reading / food hint) go to identify: no prices.
  await expect(page.getByText("Is this Britannia Marie Gold · 100 g?")).toBeVisible();
  expect(JSON.stringify(identifyBodies)).not.toMatch(/30|6000|price|amount/i);
  await expect(page.getByText("2 × 100 g pack (200 g bought)")).toBeVisible();
  await expect(page.getByText("Couldn't identify this item from the bill.", { exact: false })).toBeVisible();
  await expectNoOverflow(page);

  // One match confirmed now (Dark Fantasy); Marie Gold stays only suggested.
  await page.getByRole("group", { name: "Match for SUNF DARK FANTASY" }).getByRole("button", { name: "Yes" }).click();
    const main = page.locator("main");
  await expect(main).toContainText("BRIT MARIE GOLD");
  await expect(main).toContainText("Not matched to a product yet. Check this on the packet.");
  await expect(main).not.toContainText("22.0 g"); // Marie Gold's sugar is not shown before Yes
  await expect(page.getByRole("heading", { name: "At a glance" })).toHaveCount(0); // one confirmed item: nothing to rank
  await expect(page.getByRole("button", { name: "Check for my family" })).toHaveCount(1); // Dark Fantasy only
  await page.getByRole("button", { name: "Customer can’t scan?" }).click();
  await page.getByText("Preview the message").click();
  const preview = page.locator("pre");
  await expect(preview).toContainText("1. Sunfeast Dark Fantasy · 1 × 75 g pack (75 g bought)");
  await expect(preview).toContainText("Check these on the packet:\n- BRIT MARIE GOLD\n- ATTA");
  await expect(preview).not.toContainText("22.0 g");

  // The bill survives a reload: now the cashier confirms Marie Gold.
  await page.getByRole("button", { name: "Back to bill" }).click();
  await expect(page.locator("[data-payable]")).toHaveText("₹150.00"); // the printed prices are on the counter
  await page.reload();
  await page.getByRole("button", { name: "See summary" }).click();
  await page.getByRole("group", { name: "Match for BRIT MARIE GOLD" }).getByRole("button", { name: "Yes" }).click();
  await page.getByRole("button", { name: "No packet label (loose item)" }).click();
    await expect(main).toContainText("Matched by you from the bill · values from the RAHASYA catalogue");
  await expect(main).toContainText("In what was bought: Sugar 44.0 g"); // 2 × 100 g at 22 g per 100 g, from the engine
  await expect(page.getByRole("heading", { name: "At a glance" })).toBeVisible();
  await expect(main).toContainText("Most total sugars per 100 g among these items: Sunfeast Dark Fantasy (35.0 g), Britannia Marie Gold (22.0 g)");
  await expect(page.getByRole("button", { name: "Check for my family" })).toHaveCount(2);
  await expect(main).toContainText("Loose item with no packet label");
  await page.getByRole("button", { name: "Customer can’t scan?" }).click();
  await page.getByText("Preview the message").click();
  await expect(preview).toContainText("Britannia Marie Gold · 2 × 100 g pack (200 g bought) · per 100 g: Total sugars 22.0 g");
  await expect(preview).not.toContainText("BRIT MARIE GOLD");
  await page.getByRole("radio", { name: "ಕನ್ನಡ" }).check();
  await expect(preview).toContainText("ಬಿಡಿ ವಸ್ತುಗಳು, ಪರಿಶೀಲಿಸಲು ಲೇಬಲ್ ಇಲ್ಲ:");
  await expectNoOverflow(page);
  expect(errors).toEqual([]);
});
