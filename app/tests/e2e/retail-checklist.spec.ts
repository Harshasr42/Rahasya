// @retail Retail Connect checklist + safeguards S1 (phone in memory only), S2 (late answers discarded),
// S3 (store-internal code), S5 (no invented prices).
import { test, expect } from "@playwright/test";
import { counterAdd as add, expectNoOverflow, watchErrors } from "./helpers";
import { LIVE } from "./stubs";
import { readFileSync } from "node:fs";

const PHONE = "9876543210";

test.describe("@retail checklist", () => {
  test("RT-03 remove → Undo puts the line back", async ({ page }) => {
    await page.goto("/retail?fixture=retail");
    await add(page, "8909106018327");
    await page.getByRole("button", { name: "Remove: Boost sachet" }).click();
    await expect(page.getByText("Removed Boost sachet.")).toBeVisible();
    await page.getByRole("button", { name: "Undo" }).click();
    await expect(page.getByText("Boost sachet").first()).toBeVisible();
  });

  test("RT-04 a new packet asks for a name and price once; no price, no payment (S5)", async ({ page }) => {
    await page.goto("/retail?fixture=retail");
    await add(page, "8901234567890");
    const sheet = page.getByRole("dialog", { name: "New item" });
    await expect(sheet.getByLabel(/^Price/)).toBeFocused();
    await sheet.getByRole("button", { name: "Skip for now" }).click();
    await expect(page.getByRole("button", { name: "Paid cash" })).toHaveCount(0);
    await page.getByRole("button", { name: "Add a price: 1 item(s) left" }).click();
    await sheet.getByLabel(/^Price/).fill("0");
    await sheet.getByRole("button", { name: "Save" }).click();
    await expect(sheet.getByText("Enter a price like 25 or 25.50.")).toBeVisible();
    await expect(sheet.getByText("Looking up the name…")).toHaveCount(0); // while it looks, the price alone is enough
    await sheet.getByLabel(/^Price/).fill("25.50");
    await sheet.getByRole("button", { name: "Save" }).click();
    await expect(sheet.getByText("Type a name, so you know it next time.")).toBeVisible();
    await sheet.getByLabel("Name").fill("Loose chikki");
    await sheet.getByRole("button", { name: "Save" }).click();
    await expect(page.getByRole("button", { name: "Change price of Loose chikki, now ₹25.50" })).toBeVisible();
    // Learnt: the next bill knows it, also after a reload.
    await page.getByRole("button", { name: "Paid cash" }).click();
    await page.getByRole("button", { name: "New bill" }).click();
    await page.reload();
    await add(page, "8901234567890");
    await expect(page.getByRole("button", { name: "Change price of Loose chikki, now ₹25.50" })).toBeVisible();
    await expect(sheet).toHaveCount(0);
  });

  test("RT-05 S3 store-internal code accepted and priced from the item master", async ({ page }) => {
    await page.goto("/retail?fixture=retail");
    await add(page, "2001000000050");
    await expect(page.locator("li", { hasText: "Store-packed groundnuts 500 g" })).toContainText("₹90.00");
    await expect(page.getByText(/doesn’t look like a complete barcode/)).toHaveCount(0);
  });

  test("RT-08 a real shop never sees the demo shop, its items or its prices", async ({ page }) => {
    await page.route("**/api/products/barcode/**", (r) => r.fulfill({ status: 404, contentType: "application/json", body: JSON.stringify({ error: { code: "not_found" } }) }));
    await page.goto("/retail");
    await add(page, "7622202818332"); // priced at a simulated ₹40 in the demo shop
    await expect(page.getByRole("dialog", { name: "New item" })).toBeVisible();
    await expect(page.locator("body")).not.toContainText(/Demo Mart|Simulated|₹40/);
    await expect(page.getByLabel("Demo items")).toHaveCount(0);
  });

  test("RT-06 S2 a late answer for the previous bill never changes the next bill", async ({ page }) => {
    let n = 0;
    await page.route("**/api/products/barcode/**", async (route) => {
      n++;
      if (n === 1) {
        await new Promise((r) => setTimeout(r, 2500)); // old bill: slow, would say "nutrition"
        return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(LIVE["8909106018327"]) }).catch(() => undefined);
      }
      return route.fulfill({ status: 404, contentType: "application/json", body: JSON.stringify({ error: { code: "not_found" } }) });
    });
    await page.goto("/retail");
    await add(page, "8909106018327", { rupees: "10", name: "Boost" });
    await page.getByRole("button", { name: "Hold bill" }).click();
    await add(page, "8909106018327"); // already in the shop's list
    await page.getByRole("button", { name: "See summary" }).click();
    await expect(page.getByText("Product information unavailable")).toBeVisible();
    await page.waitForTimeout(3000);
    await expect(page.getByText("Product information unavailable")).toBeVisible();
    await expect(page.getByText(/^Nutrition available/)).toHaveCount(0);
  });

  test("RT-07 S1 hand-off: consent unticked, number validated + confirmed, preview, WhatsApp opens; number cleared and never stored; refresh keeps the bill only", async ({ page, context }) => {
    const errors = watchErrors(page);
    await page.goto("/retail?fixture=retail");
    await add(page, "8909106018327");
    await add(page, "7622202818332");
    await page.getByRole("button", { name: "See summary" }).click();
    await page.getByRole("button", { name: "Customer can’t scan?" }).click();
    const agree = page.getByLabel(/I agree to open WhatsApp/);
    await expect(agree).not.toBeChecked();
    await page.getByLabel("Your WhatsApp number").fill("12345");
    await expect(page.getByText("Enter a 10-digit Indian mobile number.")).toBeVisible();
    await page.getByLabel("Your WhatsApp number").fill(PHONE);
    await agree.check();
    await expect(page.locator("a", { hasText: "Open WhatsApp" })).toHaveAttribute("aria-disabled", "true");
    await page.getByLabel(/Yes, this is my number/).check();
    await page.getByText("Preview the message").click();
    await expect(page.locator("pre")).toContainText("Here is your RAHASYA grocery summary");
    // storage never holds the number, at any point
    const stored = async () => page.evaluate(() => JSON.stringify({ ...localStorage }) + JSON.stringify({ ...sessionStorage }));
    expect(await stored()).not.toContain(PHONE.slice(-6));
    const popup = context.waitForEvent("page");
    await context.route("https://wa.me/**", (r) => r.fulfill({ status: 200, body: "ok" }));
    await page.locator("a", { hasText: "Open WhatsApp" }).click();
    const wa = await popup;
    expect(wa.url()).toContain(`wa.me/91${PHONE}`);
    await wa.close();
    await expect(page.getByText("WhatsApp opened with your summary.")).toBeVisible();
    expect(await stored()).not.toContain(PHONE.slice(-6));
    // refresh mid-bill: bill kept, number gone
    await page.reload();
    await expect(page.locator("body")).not.toContainText(PHONE.slice(-4));
    await page.getByRole("button", { name: "Back to bill" }).click();
    await expect(page.getByText("Bill restored.", { exact: false })).toBeVisible();
    await expect(page.getByText("Boost sachet").first()).toBeVisible();
    const db = await page.evaluate(async () => {
      const d = await new Promise<IDBDatabase>((res) => (indexedDB.open("rahasya-retail-sample").onsuccess = (e) => res((e.target as IDBOpenDBRequest).result)));
      const all = await Promise.all(["items", "open", "bills"].map((n) => new Promise((res) => (d.transaction(n).objectStore(n).getAll().onsuccess = (e) => res((e.target as IDBRequest).result)))));
      d.close();
      return JSON.stringify(all);
    });
    expect(db).toContain("8909106018327");
    expect(db).not.toContain(PHONE.slice(-6));
    await page.getByRole("button", { name: "Today" }).click();
    await page.getByRole("button", { name: "Nutrition counts" }).click();
    // CSV of counts only
    const dl = page.waitForEvent("download");
    await page.getByRole("button", { name: "Download counts (CSV)" }).click();
    const csv = readFileSync(await (await dl).path(), "utf8");
    expect(csv).toMatch(/^date,metric,count/);
    expect(csv).not.toContain(PHONE.slice(-4));
    await expectNoOverflow(page);
    expect(errors).toEqual([]);
  });
});
