// @retail — the fast counter (Phase 2): gun, prices, loose items, held bills, payment, Today, offline, old database.
import { expect, test, type Page } from "@playwright/test";
import { counterAdd, expectNoOverflow, watchErrors } from "./helpers";

const BOOST = "8909106018327";
const DAIRY = "7622202818332";
const payable = (page: Page) => page.locator("[data-payable]");
const price = (page: Page, name: string) => page.getByRole("button", { name: new RegExp(`Change price of ${name}`) });
const tot = (page: Page, k: string) => page.locator(`[data-tot=${k}]`);
/** What a barcode gun does: the digits at once, then Enter, into whatever has the focus. */
const gun = async (page: Page, code: string) => {
  for (const k of code) await page.keyboard.press(k);
  await page.keyboard.press("Enter");
};
async function demo(page: Page) {
  await page.goto("/retail?fixture=retail");
  await expect(page.getByPlaceholder("Scan or type barcode")).toBeVisible();
}
async function loose(page: Page, item: RegExp, then: (p: Page) => Promise<void>) {
  await page.getByRole("button", { name: "Loose items" }).click();
  await page.getByRole("button", { name: item }).click();
  await then(page);
  await expect(page.getByRole("dialog")).toHaveCount(0);
}

test.describe("@retail counter", () => {
  test("CN-01 a gun scan into a price box adds the item, and the box keeps its text", async ({ page }) => {
    await demo(page);
    await gun(page, BOOST);
    await price(page, "Boost").click();
    const box = page.getByLabel(/^Price/);
    await box.fill("12");
    await gun(page, DAIRY);
    await expect(box).toHaveValue("12");
    await page.getByRole("button", { name: "This bill only" }).click();
    await expect(payable(page)).toHaveText("₹52.00"); // 12 + 40
    await expect(page.getByRole("list", { name: "This bill" }).getByRole("listitem")).toHaveCount(2);
  });

  test("CN-02 a price: this bill only, then from now on", async ({ page }) => {
    await demo(page);
    await counterAdd(page, BOOST);
    await price(page, "Boost").click();
    await page.getByLabel(/^Price/).fill("8");
    await page.getByRole("button", { name: "This bill only" }).click();
    await expect(payable(page)).toHaveText("₹8.00");
    await page.getByRole("button", { name: "Hold bill" }).click();
    await counterAdd(page, BOOST);
    await expect(payable(page)).toHaveText("₹10.00");
    await price(page, "Boost").click();
    await page.getByLabel(/^Price/).fill("9");
    await page.getByRole("button", { name: "From now on" }).click();
    await page.getByRole("button", { name: "Hold bill" }).click();
    await page.waitForTimeout(500); // the save commits within milliseconds; a person can't reload faster
    await page.reload();
    await counterAdd(page, BOOST);
    await expect(payable(page)).toHaveText("₹9.00");
  });

  test("CN-03 loose items by weight, by amount and by the piece; round-off is shown", async ({ page }) => {
    const errors = watchErrors(page);
    await demo(page);
    await loose(page, /Sona Masoori/, (p) => p.getByRole("button", { name: "250 g" }).click()); // 13.00
    await loose(page, /Toor dal/, async (p) => {
      await p.getByLabel("Worth (₹)").fill("20.30");
      await expect(p.getByText("Weigh: 127 g")).toBeVisible();
      await p.getByRole("button", { name: "Add this amount" }).click();
    });
    await loose(page, /Egg/, (p) => p.getByRole("button", { name: "6", exact: true }).click()); // 42.00
    await expect(payable(page)).toHaveText("₹75.00");
    await expect(page.locator("[data-total]")).toContainText("Round off −₹0.30");
    // Tap the price of a weighed line: another weight replaces it.
    await price(page, "Sona Masoori").click();
    await page.getByLabel("Another weight").fill("1.5");
    await page.getByRole("button", { name: "kg", exact: true }).click();
    await page.getByRole("button", { name: "Add this weight" }).click();
    await expect(price(page, "Sona Masoori")).toHaveText("₹78.00");
    await expectNoOverflow(page);
    expect(errors).toEqual([]);
  });

  test("CN-04 hold, start another, close the app, resume", async ({ page }) => {
    await demo(page);
    await counterAdd(page, BOOST);
    await page.getByRole("button", { name: "Hold bill" }).click();
    await counterAdd(page, DAIRY);
    await page.reload();
    await expect(payable(page)).toHaveText("₹40.00");
    await page.getByRole("button", { name: "Held (1)" }).click();
    await page.getByRole("button", { name: "Resume" }).click();
    await expect(payable(page)).toHaveText("₹10.00");
    await expect(page.getByRole("button", { name: "Held (1)" })).toBeVisible(); // the other one is now held
  });

  test("CN-05 pay, next scan starts a new bill; Today adds up; an edit counts only when paid again", async ({ page }) => {
    await demo(page);
    await counterAdd(page, BOOST);
    await page.getByRole("button", { name: "Paid cash" }).click();
    await expect(page.getByText("Not a GST tax invoice")).toBeVisible();
    await gun(page, DAIRY);
    await expect(payable(page)).toHaveText("₹40.00");
    await page.getByRole("button", { name: "Paid UPI" }).click();
    await page.goBack(); // the back button returns to the counter
    await expect(page.getByRole("list", { name: "This bill" })).toBeVisible();
    await page.reload();
    await page.getByRole("button", { name: "Today" }).click();
    await expect(tot(page, "count")).toHaveText("2");
    await expect(tot(page, "cash")).toHaveText("₹10.00");
    await expect(tot(page, "upi")).toHaveText("₹40.00");
    await expect(tot(page, "sum")).toHaveText("₹50.00");
    await page.getByRole("button", { name: /Reopen the .* ₹10\.00/ }).click();
    await page.getByRole("button", { name: "More: Boost sachet" }).click();
    await expect(payable(page)).toHaveText("₹20.00");
    await page.getByRole("button", { name: "Today" }).click();
    await expect(tot(page, "sum")).toHaveText("₹50.00");
    await page.getByRole("button", { name: "Back to bill" }).click();
    await page.getByRole("button", { name: "Paid cash" }).click();
    await page.getByRole("button", { name: "Back to bill" }).click();
    await page.getByRole("button", { name: "Today" }).click();
    await expect(tot(page, "count")).toHaveText("2");
    await expect(tot(page, "sum")).toHaveText("₹60.00");
  });

  test("CN-06 nothing covers the bill, and there is no tab bar", async ({ page }) => {
    await demo(page);
    for (const code of [BOOST, DAIRY, "8902579000738", "8901063139374", "2001000000050", "8901063093287"]) await counterAdd(page, code);
    await expect(page.getByRole("navigation", { name: "Primary navigation" })).toHaveCount(0);
    const list = (await page.locator("[data-bill]").boundingBox())!;
    const total = (await page.locator("[data-total]").boundingBox())!;
    expect(list.y + list.height).toBeLessThanOrEqual(total.y + 1);
    expect(total.y + total.height).toBeLessThanOrEqual(page.viewportSize()!.height + 1);
    const first = page.getByRole("list", { name: "This bill" }).getByRole("listitem").last(); // oldest line, at the bottom
    await first.scrollIntoViewIfNeeded();
    const row = (await first.boundingBox())!;
    expect(row.y + row.height).toBeLessThanOrEqual(total.y + 1);
  });

  test("CN-07 a database from before Phase 2 keeps its prices", async ({ page }) => {
    await page.route("**/api/products/barcode/**", (r) => r.fulfill({ status: 404, contentType: "application/json", body: JSON.stringify({ error: { code: "not_found" } }) }));
    await page.goto("/about");
    await page.evaluate(
      () =>
        new Promise<void>((res, rej) => {
          const r = indexedDB.open("rahasya-retail", 1);
          r.onupgradeneeded = () => r.result.createObjectStore("items", { keyPath: "barcode" });
          r.onerror = () => rej(r.error);
          r.onsuccess = () => {
            const t = r.result.transaction("items", "readwrite");
            t.objectStore("items").put({ barcode: "8909106018327", name: "Boost sachet", category: "Store item", pricePaise: 1100 });
            t.oncomplete = () => (r.result.close(), res());
          };
        }),
    );
    await page.goto("/retail");
    await counterAdd(page, BOOST);
    await expect(price(page, "Boost sachet")).toHaveText("₹11.00");
    await page.getByRole("button", { name: "Paid cash" }).click();
    await page.reload();
    await page.getByRole("button", { name: "Today" }).click();
    await expect(tot(page, "sum")).toHaveText("₹11.00");
  });

  test("CN-10 cancel a paid bill: asks first, leaves the totals, stays listed, and its edit copy can't bring it back", async ({ page }, info) => {
    await demo(page);
    await counterAdd(page, BOOST);
    await page.getByRole("button", { name: "Paid cash" }).click();
    await gun(page, DAIRY);
    await page.getByRole("button", { name: "Paid UPI" }).click();
    await page.getByRole("button", { name: "Edit bill" }).click(); // an open copy of the ₹40 bill
    await page.getByRole("button", { name: "Today" }).click();
    const cancel = page.getByRole("button", { name: /Cancel the .* ₹40\.00/ });
    await cancel.click();
    await page.getByRole("button", { name: "Keep bill" }).click();
    await expect(tot(page, "sum")).toHaveText("₹50.00");
    await cancel.click();
    await page.screenshot({ path: `../testdata/visual-qa/${info.project.name}/retail-cancel.png` });
    await page.getByRole("button", { name: "Cancel this bill" }).click();
    const check = async () => {
      await expect(tot(page, "count")).toHaveText("1");
      await expect(tot(page, "upi")).toHaveText("₹0.00");
      await expect(tot(page, "sum")).toHaveText("₹10.00");
      await expect(page.getByRole("list", { name: "Bills" }).getByText("Cancelled")).toBeVisible();
      await expect(page.getByRole("button", { name: /₹40\.00/ })).toHaveCount(0);
    };
    await check();
    await page.waitForTimeout(500);
    await page.reload();
    await check();
    await page.getByRole("button", { name: "Back to bill" }).click();
    await expect(payable(page)).toHaveText("₹0.00");
  });

  test("CN-08 the camera stays on: a packet held in view counts once", async ({ page }) => {
    await page.addInitScript((code) => {
      const w = window as unknown as { __show: boolean };
      w.__show = true;
      class Detector {
        static getSupportedFormats = async () => ["ean_13"];
        detect = async () => (w.__show ? [{ rawValue: code, format: "ean_13" }] : []);
      }
      Object.defineProperty(window, "BarcodeDetector", { value: Detector });
      const c = document.createElement("canvas");
      setInterval(() => c.getContext("2d")!.fillRect(0, 0, 300, 150), 100);
      Object.defineProperty(navigator, "mediaDevices", { value: { getUserMedia: async () => c.captureStream(10) } });
    }, BOOST);
    await demo(page);
    await page.getByRole("button", { name: "Scan with camera" }).click();
    await expect(payable(page)).toHaveText("₹10.00");
    await page.waitForTimeout(3000);
    await expect(payable(page)).toHaveText("₹10.00");
    await page.evaluate(() => ((window as unknown as { __show: boolean }).__show = false));
    await page.waitForTimeout(1900);
    await page.evaluate(() => ((window as unknown as { __show: boolean }).__show = true));
    await expect(payable(page)).toHaveText("₹20.00");
  });
});

test.describe("@retail @pwa offline", () => {
  test.use({ serviceWorkers: "allow" });
  test("CN-09 the counter opens and bills with the network off", async ({ page, context }) => {
    await demo(page);
    await page.evaluate(() => navigator.serviceWorker.ready.then(() => undefined));
    await page.goto("/retail"); // the real counter, controlled by the service worker from here on
    await page.reload();
    await expect(page.getByPlaceholder("Scan or type barcode")).toBeVisible();
    await context.setOffline(true);
    await page.reload();
    await counterAdd(page, BOOST, { rupees: "10", name: "Boost" });
    await page.getByRole("button", { name: "Paid cash" }).click();
    await expect(page.getByText("Paid in cash")).toBeVisible();
    await page.reload();
    await page.getByRole("button", { name: /Today|Back to bill/ }).click();
    if (await page.getByRole("button", { name: "Today" }).count()) await page.getByRole("button", { name: "Today" }).click();
    await expect(tot(page, "sum")).toHaveText("₹10.00");
    await context.setOffline(false);
  });
});
