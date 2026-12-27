// S8 critical journeys (tests/SCENARIOS.md). Live mode uses stubbed API responses built from real captured records;
// sample mode uses the recorded fixtures. Every failure must be a plain sentence with a next step.
import { test, expect } from "@playwright/test";
import { expectNoOverflow, openSampleBoost, productName, watchErrors } from "./helpers";
import { stubBarcode, typeBarcode } from "./stubs";

const FIXTURE_NAMES = /Appa|Amma|Ravi|Sample biscuit|Sample oat biscuit|fixture/i;

test.describe("@journey Scan", () => {
  test("SC-01 sample barcode → Quick View → portion → numbers update", async ({ page }) => {
    const errors = watchErrors(page);
    await openSampleBoost(page);
    const sugars = page.locator('[data-nutrient="total_sugars"]');
    const before = await sugars.innerText();
    await page.getByRole("button", { name: /Half packet/ }).click();
    await expect(page.getByRole("button", { name: /Half packet/ })).toHaveAttribute("aria-pressed", "true");
    await expect.poll(() => sugars.innerText()).not.toBe(before);
    await expectNoOverflow(page);
    expect(errors).toEqual([]);
  });

  test("SC-02 live barcode (Boost) → Quick View with community-data label, no fixture names", async ({ page }) => {
    await stubBarcode(page);
    await page.goto("/barcode");
    await typeBarcode(page, "8909106018327");
    await expect(page).toHaveURL(/\/product$/);
    await expect(productName(page)).toHaveText(/Boost/);
    await expect(page.getByText(/Open Food Facts/).first()).toBeVisible();
    await expect(page.locator("body")).not.toContainText(FIXTURE_NAMES);
    await expect(page.getByText("Sample — not live")).toHaveCount(0);
  });

  test("SC-03 record with no name (Dairy Milk) → 'Name not in record' → add a name → labelled 'added by you'", async ({ page }) => {
    await stubBarcode(page);
    await page.goto("/barcode");
    await typeBarcode(page, "7622202818332");
    await expect(productName(page)).toHaveText("Name not in record");
    await page.getByRole("button", { name: "Add a name" }).click();
    await page.getByLabel("Add a name").fill("Dairy Milk");
    await page.getByRole("button", { name: "Save", exact: true }).click();
    await expect(productName(page)).toHaveText("Dairy Milk");
    await expect(page.getByText("Name added by you")).toBeVisible();
    await page.reload();
    await expect(page.getByText("Name added by you")).toBeVisible(); // kept on the device
  });

  test("SC-04 Glucon-D (0 g sugars, dextrose first) → 'Looks inconsistent — check the packet'", async ({ page }) => {
    await stubBarcode(page);
    await page.goto("/barcode");
    await typeBarcode(page, "8901542016226");
    await expect(page.getByText("Looks inconsistent — check the packet")).toBeVisible();
    await expect(page.getByText(/first ingredient is “Dextrose/)).toBeVisible();
  });

  test("SC-05 unknown barcode → the label photo (never a dead end); the other ways keep the barcode", async ({ page }) => {
    await stubBarcode(page, "404");
    await page.goto("/barcode");
    await typeBarcode(page, "8902579000738");
    await expect(page.getByRole("heading", { name: /You’re the first to scan this!/ })).toBeVisible();
    await expect(page.getByRole("button", { name: "Snap the back label" })).toBeVisible();
    await page.getByRole("button", { name: "Other ways" }).click();
    for (const way of [/Search by name/, /Type the values/]) await expect(page.getByRole("link", { name: way })).toBeVisible();
    for (const way of [/Check the barcode digits/, /Name the product yourself/]) await expect(page.getByRole("button", { name: way })).toBeVisible();
    await page.getByRole("link", { name: /Type the values/ }).click();
    await expect(page).toHaveURL(/\/scan\?barcode=8902579000738/);
    await expect(page.getByText("For barcode 8902579000738", { exact: false })).toBeVisible();
  });

  test("SC-06 recovery → type values by hand opens the manual form", async ({ page }) => {
    await stubBarcode(page, "404");
    await page.goto("/barcode");
    await typeBarcode(page, "8902579000738");
    await page.getByRole("button", { name: "Other ways" }).click();
    await page.getByRole("link", { name: /Type the values from the packet/ }).click();
    await expect(page).toHaveURL(/manual=1/);
    await expect(page.getByRole("heading", { name: /type|enter/i }).first()).toBeVisible();
  });

  test("SC-07 wrong check digit → plain message, no lookup spent (S3)", async ({ page }) => {
    const calls = await stubBarcode(page);
    await page.goto("/barcode");
    await typeBarcode(page, "8909106018328");
    await expect(page.locator("main:visible [role=alert]").first()).toContainText("last digit doesn’t match");
    expect(calls()).toBe(0);
  });

  test("SC-08 shop's own code (prefix 20–29) is accepted → recovery explains only the shop knows it (S3)", async ({ page }) => {
    await stubBarcode(page, "404");
    await page.goto("/barcode");
    await typeBarcode(page, "2012345000009");
    await expect(page.getByText(/so only that shop knows it/)).toBeVisible();
    await expect(page.getByText(/first to scan/)).toHaveCount(0); // we can't know that
  });

  for (const [mode, text] of [
    ["429", "Too many lookups right now"],
    ["503", "temporarily unavailable"],
    ["offline", "offline"],
  ] as const) {
    test(`SC-09 ${mode} → plain message → Try again succeeds`, async ({ page }) => {
      const errors = watchErrors(page);
      await stubBarcode(page, [mode, "ok"]);
      await page.goto("/barcode");
      await typeBarcode(page, "8909106018327");
      await expect(page.locator("main:visible [role=alert]").first()).toContainText(new RegExp(text, "i"));
      await expect(page.getByRole(mode === "503" ? "button" : "link", { name: mode === "503" ? "Snap the back label" : /Photograph the nutrition label/ })).toBeVisible();
      await expect(page.getByText(/first to scan/)).toHaveCount(0);
      await page.getByRole("button", { name: "Try again" }).click();
      await expect(page).toHaveURL(/\/product$/);
      expect(errors.filter((e) => !/Failed to load resource|ERR_INTERNET_DISCONNECTED/.test(e))).toEqual([]);
    });
  }

  test("SC-10 slow lookup can be cancelled; the typed code is kept", async ({ page }) => {
    await stubBarcode(page, "hang");
    await page.goto("/barcode");
    await typeBarcode(page, "8909106018327");
    await expect(page.getByText(/Looking up 8909106018327/)).toBeVisible();
    await page.getByRole("button", { name: "Cancel" }).click();
    await expect(page.getByLabel(/type the barcode/i)).toHaveValue("8909106018327");
  });

  test("SC-11 duplicate submit while a lookup runs sends one request", async ({ page }) => {
    const calls = await stubBarcode(page, "ok", 800);
    await page.goto("/barcode");
    await page.getByLabel(/type the barcode/i).fill("8909106018327");
    await page.getByLabel(/type the barcode/i).press("Enter");
    await page.getByLabel(/type the barcode/i).press("Enter");
    await expect(page).toHaveURL(/\/product$/);
    expect(calls()).toBe(1);
  });

  test("SC-12 camera on a page without camera support → plain message, typing still works", async ({ page }) => {
    await page.addInitScript(() => Object.defineProperty(navigator, "mediaDevices", { value: undefined, configurable: true }));
    await page.goto("/barcode");
    await page.getByRole("button", { name: "Start camera" }).click();
    await expect(page.getByText(/doesn’t give websites camera access/)).toBeVisible();
    await expect(page.getByLabel(/type the barcode/i)).toBeEnabled();
  });

  test("SC-13 camera permission denied → plain message", async ({ page }) => {
    await page.addInitScript(() => {
      Object.defineProperty(navigator, "mediaDevices", {
        value: { getUserMedia: () => Promise.reject(new DOMException("denied", "NotAllowedError")) },
        configurable: true,
      });
    });
    await page.goto("/barcode");
    await page.getByRole("button", { name: "Start camera" }).click();
    await expect(page.getByText(/permission request may have been dismissed/)).toBeVisible();
  });
});

test.describe("@journey Compare, Family, Saved, More", () => {
  test("CP-01 sample → Compare → alternatives with trade-offs, no overall winner", async ({ page }) => {
    await openSampleBoost(page);
    await page.goto("/compare"); // not one of the five Stitch tabs; the route is kept
    await page.getByRole("link", { name: /Alternatives to Boost/ }).click();
    await expect(page.getByText(/Trade-off/).first()).toBeVisible();
    await page.getByRole("button", { name: "Why this?" }).click();
    await expect(page.getByText(/records match this category/)).toBeVisible();
    await expect(page.getByText(/Compared per 100 g with per 100 g only/)).toBeVisible();
    await expect(page.getByText(/Community data, not checked against your packet/).first()).toBeVisible();
    await expect(page.locator("main:visible")).not.toContainText(/is the winner|best choice|healthier/i);
  });

  test("CP-02 Compare with no product → empty state with one action", async ({ page }) => {
    await page.goto("/compare");
    await expect(page.getByText("Pick a product first")).toBeVisible();
    await page.getByRole("link", { name: "Scan barcode" }).click();
    await expect(page).toHaveURL(/\/barcode/);
  });

  test("FM-00 Family with no members → empty state with one action", async ({ page }) => {
    await page.goto("/family");
    await expect(page.getByText("Add the people you shop for")).toBeVisible();
    await expect(page.getByRole("link", { name: "Add member" })).toBeVisible();
  });

  test("SV-01 save a product → it appears under Saved → remove it", async ({ page }) => {
    await openSampleBoost(page);
    await page.getByRole("button", { name: "Save Calculation" }).click();
    await page.getByRole("navigation", { name: "Primary navigation" }).getByRole("link", { name: "Saved" }).click();
    const starred = page.locator("section", { has: page.getByRole("heading", { name: "Starred" }) });
    await expect(starred.getByText(/Boost/)).toBeVisible();
    await starred.getByRole("button", { name: /Remove Boost/ }).click();
    await expect(starred).toHaveCount(0); // shown only when there is something in it
  });

  test("SV-02 saved live product reopens with every API blocked, after a fresh page (browser restart) @saved", async ({ page, context }) => {
    await stubBarcode(page);
    await page.goto("/barcode");
    await typeBarcode(page, "8909106018327");
    await page.getByRole("button", { name: "Save Calculation" }).click();
    await expect(page.getByText("Calculation saved")).toBeVisible();
    await page.close();
    const p2 = await context.newPage();
    const errors = watchErrors(p2);
    let apiCalls = 0;
    await p2.route("**/api/**", (r) => (apiCalls++, r.abort("internetdisconnected")));
    await p2.goto("/saved");
    const starred = p2.locator("section", { has: p2.getByRole("heading", { name: "Starred" }) });
    await starred.getByRole("link", { name: /Boost/ }).click();
    await expect(productName(p2)).toHaveText(/Boost/);
    await expect(p2.getByText(/Saved copy from \d{4}-\d{2}-\d{2}/)).toBeVisible();
    expect(apiCalls).toBe(0);
    expect(errors).toEqual([]);
  });

  test("SV-03 clear all removes starred products and their offline copies; history stays @saved", async ({ page }) => {
    await openSampleBoost(page);
    await page.getByRole("button", { name: "Save Calculation" }).click();
    await expect(page.getByText("Calculation saved")).toBeVisible();
    await page.goto("/saved");
    page.once("dialog", (d) => d.accept());
    await page.getByRole("button", { name: "Clear all saved" }).click();
    await expect(page.getByRole("heading", { name: "Starred" })).toHaveCount(0);
    const history = page.locator("section", { has: page.getByRole("heading", { name: "Recently checked" }) });
    await expect(history.getByText(/Boost/)).toBeVisible();
  });

  // Label intelligence is kept in the code (unit-tested) but is not in the approved Stitch layouts (owner decision G2).
  test.skip("LI-01 teaspoons ≈ total sugar; no ingredient list → every allergen 'Not enough information' @intel", async ({ page }) => {
    await openSampleBoost(page);
    await expect(page.getByTestId("teaspoons")).toContainText(/≈ \d+(\.5)? tsp/);
    await expect(page.getByTestId("teaspoons")).toContainText("total sugar");
    await page.getByRole("button", { name: "Allergens, diet and ingredients" }).click();
    await expect(page.getByText(/^Milk: Not enough information$/)).toBeVisible();
    await expect(page.getByText("No ingredient list on record. Check the packet.")).toBeVisible();
    await expect(page.locator("body")).not.toContainText(/safe|Jain-compliant/i);
  });

  test.skip("LI-02 ingredient decoder: sugar names counted, INS-free items listed, allergens not found @intel", async ({ page }) => {
    await stubBarcode(page);
    await page.goto("/barcode");
    await typeBarcode(page, "8901542016226");
    await page.getByRole("button", { name: "Allergens, diet and ingredients" }).click();
    await expect(page.getByText(/Sugar names in the ingredients: 1 \(dextrose\)/)).toBeVisible();
    await expect(page.getByText(/^Milk: Not found in the available ingredient information$/)).toBeVisible();
    await expectNoOverflow(page);
  });

  test("NAV-01 every tab opens and marks itself current", async ({ page }) => {
    await page.goto("/");
    const nav = page.getByRole("navigation", { name: "Primary navigation" });
    for (const [name, url] of [["Family", /\/family$/], ["Scan", /\/scan$/], ["Saved", /\/saved$/], ["Home", /\/$/]] as const) {
      await nav.getByRole("link", { name }).click();
      await expect(page).toHaveURL(url);
      await expect(nav.getByRole("link", { name })).toHaveAttribute("aria-current", "page");
    }
    await nav.getByRole("link", { name: "Tracking" }).click();
    await expect(page).toHaveURL(/\/tracking$/);
  });

  test("NAV-02 More lists only working destinations", async ({ page }) => {
    await page.goto("/more");
    for (const name of [/Retail Connect/, /About and sources/]) {
      await page.getByRole("link", { name }).click();
      await expect(page).not.toHaveURL(/\/more$/);
      await expect(page.locator("h1:visible").first()).toBeVisible();
      await page.goBack();
      await expect(page).toHaveURL(/\/more$/);
      await expect(page.locator("h1:visible").first()).toHaveText("More");
    }
  });

  test("KB-01 keyboard only: Tab to Scan food label, Enter opens Scan Food", async ({ page }) => {
    await page.goto("/");
    for (let i = 0; i < 8; i++) {
      await page.keyboard.press("Tab");
      if (await page.evaluate(() => document.activeElement?.textContent?.includes("Scan food label"))) break;
    }
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(/\/scan$/);
  });

  test("LN-01 a very long typed name never overflows", async ({ page }) => {
    await stubBarcode(page);
    await page.goto("/barcode");
    await typeBarcode(page, "7622202818332");
    await page.getByRole("button", { name: "Add a name" }).click();
    await page.getByLabel("Add a name").fill("Supercalifragilisticexpialidocious-chocolate-with-an-extremely-long-name-x");
    await page.getByRole("button", { name: "Save", exact: true }).click();
    await expectNoOverflow(page);
  });
});
