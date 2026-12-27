// S6 visual QA: screenshots of every main screen at 360 / 412 / 1366 px into testdata/visual-qa, an axe scan
// (WCAG 2 A/AA) and an overflow check on each. Run: npx playwright test --grep @visual
import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { expectNoOverflow, counterAdd, makePhoto, openSampleBoost, watchErrors, addMember, addToLog } from "./helpers";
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
  // Full-page shots: load lazy photos and let the one-time entrance finish first.
  await page.evaluate(() => document.querySelectorAll("img[loading=lazy]").forEach((i) => ((i as HTMLImageElement).loading = "eager")));
  await page.waitForFunction(() => [...document.images].every((i) => i.complete));
  await page.waitForTimeout(1200);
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

  test("family dashboard, member day, who-is-this-for", async ({ page }, info) => {
    test.setTimeout(90_000); // four full audits (screenshots wait for photos) in one test
    await page.goto("/family/add");
    await audit(page, "family-add-member", info.project.name);
    await addMember(page, "Asha", { self: true });
    await page.reload(); // proves the member is committed to IndexedDB, not only in memory
    await expect(page.getByRole("link", { name: /Asha/ })).toBeVisible();
    await openSampleBoost(page);
    await page.locator("#who").scrollIntoViewIfNeeded();
    await audit(page, "scan-who-is-this-for", info.project.name);
    await page.locator("#who").getByRole("button", { name: "Add to Asha’s today" }).click();
    await expect(page.locator("#who").getByText("Added to today")).toBeVisible();
    await page.goto("/family");
    await audit(page, "family-dashboard", info.project.name);
    await page.getByRole("link", { name: /Asha/ }).click();
    await audit(page, "family-member-day", info.project.name);
    await page.goto("/more/privacy");
    await audit(page, "privacy", info.project.name);
  });

  test("who-is-this-for fit card (Check + Fits rows)", async ({ page }, info) => {
    await addMember(page, "Ravi", { self: true, sodiumMg: "1" });
    await addMember(page, "Chinnu", { age: "6" });
    await openSampleBoost(page);
    await page.getByTestId("fit-card").scrollIntoViewIfNeeded();
    await audit(page, "product-fit-card", info.project.name);
  });

  test("claim check (expanded) and member targets with today + portion (step 4)", async ({ page }, info) => {
    await addMember(page, "Ravi", { self: true, sodiumMg: "1" });
    await page.goto("/scan?fixture=clear");
    const [fc] = await Promise.all([page.waitForEvent("filechooser"), page.getByRole("button", { name: /Upload from Gallery/ }).click()]);
    await fc.setFiles(await makePhoto(page));
    await page.getByRole("button", { name: "Extract Nutrition Information" }).click();
    await page.getByRole("button", { name: "Confirm Nutrition Details" }).click();
    await page.getByRole("link", { name: "Open Portion Calculator" }).click();
    const card = page.getByTestId("claim-check");
    await card.getByRole("button", { name: /See each claim/ }).click();
    await card.scrollIntoViewIfNeeded();
    await audit(page, "product-claim-check", info.project.name);
    await page.getByRole("group", { name: "Who will consume this?" }).getByRole("button", { name: "Ravi" }).click();
    await page.getByTestId("member-targets").scrollIntoViewIfNeeded();
    await audit(page, "product-member-targets", info.project.name);
  });

  test("trust line on the product card; Family 'This week' expanded (step 6)", async ({ page }, info) => {
    await page.route("**/api/catalogue", (r) => r.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ products: [] }) }));
    await addMember(page, "Ravi", { self: true, sodiumMg: "1" });
    await openSampleBoost(page);
    await page.locator("[data-trust-line]").scrollIntoViewIfNeeded();
    await audit(page, "product-trust-line", info.project.name);
    await addToLog(page, "Ravi");
    await page.goto("/family");
    await page.getByRole("button", { name: "Top foods and more" }).click();
    await page.getByRole("region", { name: "This week" }).scrollIntoViewIfNeeded();
    await audit(page, "family-this-week", info.project.name);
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

test.describe("@visual Phase D", () => {
  test("retail bill with lines, consent form", async ({ page }, info) => {
    await page.goto("/retail?fixture=retail");
    await page.getByPlaceholder("Scan or type barcode").fill("8901234567890");
    await page.getByRole("button", { name: "Add", exact: true }).click();
    await audit(page, "retail-new-item", info.project.name);
    await page.getByRole("button", { name: "Skip for now" }).click();
    for (const code of ["8909106018327", "2001000000050", "7622202818332", "8901063093287"]) await counterAdd(page, code);
    await page.getByRole("button", { name: "Loose items" }).click();
    await audit(page, "retail-loose", info.project.name);
    await page.getByRole("button", { name: /Toor dal/ }).click();
    await page.getByLabel("Worth (₹)").fill("20.50");
    await audit(page, "retail-loose-weight", info.project.name);
    await page.getByRole("button", { name: "Add this amount" }).click();
    await audit(page, "retail-bill", info.project.name);
    await page.getByRole("button", { name: /Add a price/ }).click();
    await page.getByLabel(/^Price/).fill("35");
    await page.getByLabel("Name").fill("Local chikki");
    await page.getByRole("button", { name: "Save" }).click();
    await page.getByRole("button", { name: "Paid UPI" }).click();
    await expect(page.getByText("Paid by UPI")).toBeVisible();
    await page.waitForTimeout(3000);
    await audit(page, "retail-done", info.project.name);
    await page.getByRole("button", { name: "See summary" }).click();
    await page.getByRole("button", { name: "Customer can’t scan?" }).click();
    await audit(page, "retail-consent", info.project.name);
    await page.getByRole("button", { name: "Back to bill" }).click();
    await page.getByRole("button", { name: "Today" }).click();
    await audit(page, "retail-today", info.project.name);
  });

  // Not in the approved visible design (see rahasya.spec.ts, RC-01): there is no button to open it from.
  test.skip("Rahasya Connect summary step", async ({ page }, info) => {
    await openSampleBoost(page);
    await page.getByRole("button", { name: "Report a concern" }).first().click();
    await page.getByRole("button", { name: "I suspect something is wrong" }).click();
    await page.getByRole("button", { name: /misleading nutrition/ }).click();
    await page.getByRole("button", { name: "Next" }).click();
    await page.getByRole("button", { name: "Next" }).click();
    await audit(page, "rahasya-connect", info.project.name);
  });
});
