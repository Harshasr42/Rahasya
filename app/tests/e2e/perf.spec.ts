// @perf — Quick View time to interactive on an emulated mid-range Android (4× CPU throttle, ~Fast 3G), production build.
import { test, expect } from "@playwright/test";
import { stubBarcode, typeBarcode } from "./stubs";

test("@perf Quick View TTI (mid-range Android emulation)", async ({ page, context }) => {
  const cdp = await context.newCDPSession(page);
  await cdp.send("Emulation.setCPUThrottlingRate", { rate: 4 });
  await cdp.send("Network.emulateNetworkConditions", { offline: false, latency: 150, downloadThroughput: (1.6 * 1024 * 1024) / 8, uploadThroughput: (750 * 1024) / 8 });
  await stubBarcode(page);
  const t0 = Date.now();
  await page.goto("/barcode");
  await expect(page.getByRole("button", { name: "Find" })).toBeVisible();
  const ready = Date.now() - t0;
  await page.getByLabel(/type the barcode/i).fill("8909106018327");
  const t1 = Date.now();
  await page.getByRole("button", { name: "Find" }).click();
  await expect(page.locator('[data-nutrient="total_sugars"]')).toBeVisible();
  await expect(page.getByRole("button", { name: /Half packet/ })).toBeEnabled();
  const quick = Date.now() - t1;
  const cold = Date.now();
  await page.goto("/product");
  await expect(page.locator('[data-nutrient="total_sugars"]')).toBeVisible();
  const reload = Date.now() - cold;
  console.log(`PERF barcode screen ready: ${ready} ms · Find → Quick View interactive: ${quick} ms · Quick View cold load: ${reload} ms`);
  void typeBarcode;
});
