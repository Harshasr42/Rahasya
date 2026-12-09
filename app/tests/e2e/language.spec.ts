// @lang — English / ಕನ್ನಡ switch: kept on the device, applied everywhere, numbers identical, no hydration errors.
import { test, expect } from "@playwright/test";
import { openSampleBoost, watchErrors } from "./helpers";

test.describe("@lang", () => {
  test("LG-01 switch to Kannada in More → tabs and Scan in Kannada; survives reload; numbers identical", async ({ page }) => {
    const errors = watchErrors(page);
    await openSampleBoost(page);
    const enNumber = await page.locator('[data-nutrient="total_sugars"] .tabular-nums').first().textContent();
    await page.goto("/more");
    await page.getByRole("radio", { name: "ಕನ್ನಡ" }).click();
    await expect(page.getByRole("navigation", { name: "ಮುಖ್ಯ ವಿಭಾಗಗಳು" }).getByText("ಕುಟುಂಬ")).toBeVisible();
    await expect(page.getByText("ಸ್ಥಳೀಯ ಭಾಷಿಕರ ಪರಿಶೀಲನೆಗೆ ಬಾಕಿ", { exact: false })).toBeVisible();
    await page.reload();
    await expect(page.locator("html")).toHaveAttribute("lang", "kn");
    await page.goto("/barcode?fixture=barcode");
    await page.getByLabel("ಅಥವಾ ಬಾರ್‌ಕೋಡ್ ಸಂಖ್ಯೆಯನ್ನು ಟೈಪ್ ಮಾಡಿ").fill("8909106018327");
    await page.getByRole("button", { name: "ಹುಡುಕಿ" }).click();
    await expect(page).toHaveURL(/\/product$/);
    await expect(page.locator('[data-nutrient="total_sugars"] .tabular-nums').first()).toHaveText(enNumber ?? "");
    await page.goto("/more");
    await page.getByRole("radio", { name: "English" }).click();
    await expect(page.getByRole("navigation", { name: "Primary navigation" })).toBeVisible();
    expect(errors.filter((e) => /hydrat/i.test(e))).toEqual([]);
  });
});
