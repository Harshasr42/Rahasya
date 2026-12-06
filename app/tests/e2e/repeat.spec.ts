// @repeat — robustness before a demo: each core journey runs REPEAT times (default 10) against the production build,
// with a random network delay of up to 3 s and injected failures. Run: npx playwright test --grep @repeat --project m412
import { test, expect } from "@playwright/test";
import { stubBarcode, typeBarcode } from "./stubs";
import { watchErrors } from "./helpers";

const N = Number(process.env.REPEAT ?? 10);
const ignorable = (e: string) => /Failed to load resource|ERR_INTERNET_DISCONNECTED|turnstile/i.test(e);

test.describe("@repeat", () => {
  test.describe.configure({ timeout: 120_000 });
  for (let i = 1; i <= N; i++) {
    test(`R-${i} live scan with up to 3 s delay → Quick View`, async ({ page }) => {
      const errors = watchErrors(page);
      await stubBarcode(page, "ok", 3000);
      await page.goto("/barcode");
      await typeBarcode(page, i % 2 ? "8909106018327" : "7622202818332");
      await expect(page).toHaveURL(/\/product$/, { timeout: 10_000 });
      await expect(page.locator("h1:visible").first()).not.toBeEmpty();
      expect(errors.filter((e) => !ignorable(e))).toEqual([]);
    });
    test(`R-${i} injected failure (${["429", "503", "offline"][i % 3]}) then retry → Quick View`, async ({ page }) => {
      const errors = watchErrors(page);
      await stubBarcode(page, [(["429", "503", "offline"] as const)[i % 3], "ok"], 1500);
      await page.goto("/barcode");
      await typeBarcode(page, "8909106018327");
      await page.getByRole("button", { name: "Try again" }).click();
      await expect(page).toHaveURL(/\/product$/, { timeout: 10_000 });
      expect(errors.filter((e) => !ignorable(e))).toEqual([]);
    });
    test(`R-${i} unknown code → recovery, every time`, async ({ page }) => {
      await stubBarcode(page, "404", 3000);
      await page.goto("/barcode");
      await typeBarcode(page, "8902579000738");
      await expect(page.getByRole("heading", { name: /couldn’t find an exact match yet/ })).toBeVisible({ timeout: 10_000 });
    });
  }
});
