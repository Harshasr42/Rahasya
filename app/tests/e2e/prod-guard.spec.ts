// @prodguard — a normal production build (`npm run build`) must not enter sample mode by any route.
// Run: npm run build && PROD_GUARD=1 npx playwright test --grep @prodguard
import { test, expect, type Page } from "@playwright/test";

test.skip(!process.env.PROD_GUARD, "needs a build without NEXT_PUBLIC_ALLOW_FIXTURES");

const mode = (page: Page) => page.evaluate(() => JSON.parse(sessionStorage.getItem("rahasya.state.v1") ?? "{}").mode?.kind ?? null);

for (const path of ["/scan?fixture=clear", "/barcode?fixture=barcode", "/search?fixture=catalogue", "/retail?fixture=retail"]) {
  test(`@prodguard ${path} stays live`, async ({ page }) => {
    await page.goto(path);
    await page.locator("main, input").first().waitFor();
    await page.waitForTimeout(1500); // live /scan never reaches network idle (human-check widget)
    // Search shows sample rows only after a query.
    if (path.startsWith("/search")) {
      await page.locator("input").first().fill("Sample biscuit");
      await page.waitForTimeout(1500);
    }
    await expect(page.locator("body")).not.toContainText(/Sample mode|Sample — not live|\(fixture\)/);
    expect(await mode(page)).not.toBe("fixture");
  });
}

test("@prodguard sample state and sample history left on the device are not used", async ({ page }) => {
  await page.addInitScript(() => {
    sessionStorage.setItem("rahasya.state.v1", JSON.stringify({ mode: { kind: "fixture", name: "clear" }, scan: { scanId: "fixture-clear", product: { name: "Sample biscuit (fixture)" }, nutrients: [] } }));
    localStorage.setItem("rahasya.recents.v1", JSON.stringify([{ kind: "sample", ref: "clear", label: "Sample biscuit (fixture)", at: new Date().toISOString(), checkedAt: null, saved: true, sample: true }]));
  });
  for (const path of ["/", "/product", "/saved"]) {
    await page.goto(path);
    await page.locator("main, input").first().waitFor();
    await page.waitForTimeout(1500); // live /scan never reaches network idle (human-check widget)
    // Search shows sample rows only after a query.
    if (path.startsWith("/search")) {
      await page.locator("input").first().fill("Sample biscuit");
      await page.waitForTimeout(1500);
    }
    await expect(page.locator("body")).not.toContainText("Sample biscuit");
  }
});
