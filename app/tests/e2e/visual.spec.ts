// S6 visual QA: screenshots of every main screen at 360 / 412 / 1366 px into testdata/visual-qa, an axe scan
// (WCAG 2 A/AA) and an overflow check on each. Run: npx playwright test --grep @visual
import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { expectNoOverflow, openSampleBoost, watchErrors } from "./helpers";
import path from "node:path";

const OUT = path.resolve(__dirname, "../../../testdata/visual-qa");

const ROUTES: [string, string][] = [
  ["scan-home", "/"],
  ["scan-barcode", "/barcode"],
  ["scan-photo", "/scan"],
  ["scan-search", "/search"],
  ["compare-empty", "/compare"],
  ["family-empty", "/family"],
  ["saved", "/saved"],
  ["more", "/more"],
  ["about", "/about"],
  ["retail-sample", "/retail?fixture=retail"],
];

async function audit(page: import("@playwright/test").Page, name: string, project: string) {
  // Not "networkidle": the Turnstile widget polls forever on the photo screen.
  await page.waitForLoadState("load");
  await page.waitForTimeout(400);
  await expectNoOverflow(page);
  await page.screenshot({ path: path.join(OUT, project, `${name}.png`), fullPage: true });
  const axe = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa"]).analyze();
  const serious = axe.violations.filter((v) => v.impact === "serious" || v.impact === "critical");
  expect(serious.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).slice(0, 3).join(" | ")}`), `axe on ${name}`).toEqual([]);
}

test.describe("@visual S6 baseline", () => {
  for (const [name, route] of ROUTES) {
    test(`${name}`, async ({ page }, info) => {
      const errors = watchErrors(page);
      await page.goto(route);
      await audit(page, name, info.project.name);
      expect(errors.filter((e) => !/turnstile|challenges\.cloudflare/i.test(e))).toEqual([]);
    });
  }

  test("quick-view (sample Boost)", async ({ page }, info) => {
    await openSampleBoost(page);
    await audit(page, "scan-quick-view", info.project.name);
  });

  test("compare-alternatives (sample Boost)", async ({ page }, info) => {
    await openSampleBoost(page);
    await page.goto("/compare");
    await audit(page, "compare-hub", info.project.name);
    await page.getByRole("link", { name: /Alternatives to/ }).click();
    await expect(page).toHaveURL(/\/choose/);
    await audit(page, "compare-alternatives", info.project.name);
  });

  test("family (sample Boost)", async ({ page }, info) => {
    await openSampleBoost(page);
    await page.getByRole("link", { name: /family/i }).first().click();
    await expect(page).toHaveURL(/\/family/);
    await audit(page, "family-lens", info.project.name);
  });

  test("barcode recovery (unknown code, API stubbed)", async ({ page }, info) => {
    await page.route("**/api/products/barcode/**", (r) =>
      r.fulfill({ status: 404, contentType: "application/json", body: JSON.stringify({ error: { code: "not_found" }, discovery: { storeInternal: false } }) }),
    );
    await page.goto("/barcode");
    await page.getByLabel(/type the barcode/i).fill("8902579000738");
    await page.getByRole("button", { name: "Find" }).click();
    await expect(page.getByRole("heading", { name: /couldn’t find an exact match yet/i })).toBeVisible();
    await audit(page, "scan-recovery", info.project.name);
  });
});
