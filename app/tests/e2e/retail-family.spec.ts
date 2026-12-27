// @journey @retailfamily — the customer scans the store QR → /share/[token] → three takeaways → "Check for My Family"
// (on-device Family Lens only) → "Save Basket to Kitchen Staples". The share API is stubbed: e2e has no Supabase session.
import { test, expect } from "@playwright/test";
import { addMember, expectNoOverflow, watchErrors } from "./helpers";

const TOKEN = "A".repeat(43);
const none = { energy: null, protein: null, total_sugars: null, added_sugars: null, saturated_fat: null, trans_fat: null, sodium: null, fibre: null };
const card = {
  store: "RAHASYA Demo Mart",
  facts: [
    { id: "f1", kind: "item_amount", item: "Boost sachet", nutrientId: "total_sugars", value: "9.5", unit: "g", display: "9.5 g", qty: 2 },
    { id: "f2", kind: "item_amount", item: "Cadbury Dairy Milk", nutrientId: "total_sugars", value: "24", unit: "g", display: "24 g", qty: 1 },
    { id: "f3", kind: "item_amount", item: "Boost sachet", nutrientId: "sodium", value: "60", unit: "mg", display: "60 mg", qty: 2 },
    { id: "f4", kind: "missing", item: "Loose chikki", nutrientId: null },
  ],
  basket: [
    { name: "Boost sachet", qty: 2, kind: "treat", ref: null, code: "8909106018327", ing: "Malt extract, sugar, cocoa solids", amounts: { ...none, sodium: "0.03", total_sugars: "4.7" } },
    { name: "Cadbury Dairy Milk", qty: 1, kind: "treat", ref: null, code: "7622202818332", ing: "Sugar, milk solids, cocoa butter", amounts: { ...none, sodium: "0.05", total_sugars: "24" } },
  ],
};

test.describe("@journey @retailfamily Retail → Family", () => {
  test("RF-01 share page → takeaways → family check stays on the device → save basket", async ({ page }) => {
    const errors = watchErrors(page);
    const sent: string[] = [];
    page.on("request", (r) => r.method() !== "GET" && sent.push(r.postData() ?? ""));
    await page.route(`**/api/share/${TOKEN}/basket`, (route) => route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ card, swaps: [] }) }));
    await page.route(`**/api/share/${TOKEN}`, (route) => route.fulfill({ status: 200, contentType: "image/png", body: Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==", "base64") }));

    await addMember(page, "Asha", { self: true, age: "34" });
    await page.goto(`/share/${TOKEN}`);
    await expect(page.getByRole("heading", { name: "Three things to know" })).toBeVisible();
    await expect(page.getByText(/Sugar: Cadbury Dairy Milk \(24 g\), Boost sachet \(9\.5 g\)\./)).toBeVisible();
    await expect(page.getByText(/1 staples?, 3 treats|0 staples, 3 treats/)).toBeVisible();

    await expect(page.getByText("Not checked, no record found. Read the packet: Loose chikki.")).toBeVisible();
    await page.getByRole("button", { name: "Check for My Family" }).click();
    const result = page.getByRole("list", { name: "Family check" });
    await expect(result.getByText("Asha")).toBeVisible();
    await expect(result.getByText("2 items: nothing found on their labels.")).toBeVisible(); // a whole pack is not held against a day limit
    expect(sent.join("")).not.toContain("Asha");

    await page.getByRole("button", { name: "Save Basket to Kitchen Staples" }).click();
    await expect(page.getByText("Saved 2 items on this device.")).toBeVisible();
    await page.getByRole("link", { name: "Open Saved" }).click();
    await expect(page.getByText("Boost sachet").first()).toBeVisible();
    await expectNoOverflow(page);
    expect(errors).toEqual([]);
  });

  test("RF-02 an expired link says so and offers nothing else", async ({ page }) => {
    await page.route(`**/api/share/${TOKEN}/basket`, (route) => route.fulfill({ status: 404, contentType: "application/json", body: JSON.stringify({ error: { code: "not_found", message: "gone" } }) }));
    await page.goto(`/share/${TOKEN}`);
    await expect(page.getByText("This link has expired or was turned off.")).toBeVisible();
    await expect(page.getByRole("button", { name: "Check for My Family" })).toHaveCount(0);
  });
});
