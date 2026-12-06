// @demo — the 9-step judges' demo journey (docs: ../../DEMO.md), end to end, twice:
//   live:    the real screens in live mode; /api lookups answered from the RECORDED fixtures (no paid AI call: the AI
//            route is refused so the labelled standard summary shows, as it does without a key)
//   offline: every /api request blocked; the same journey on the built-in sample records
import { test, expect, type Page, type BrowserContext } from "@playwright/test";
import { expectNoOverflow, watchErrors } from "./helpers";
import { LIVE } from "./stubs";
import { sampleCompare } from "../../src/fixtures/sampleCompare";
import type { ProductInfo } from "../../src/contracts";
import type { NutrientRecord } from "../../src/types/nutrition";
import type { Goal } from "../../src/nutrition/alternatives";

test.use({ serviceWorkers: "allow" });

type Mode = "live" | "offline";
const PHONE = "9876543210";

async function stubLive(page: Page) {
  await page.route("**/api/products/barcode/**", (r) => {
    const code = r.request().url().split("/").pop()!.split("?")[0];
    const b = LIVE[code];
    return b
      ? r.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(b) })
      : r.fulfill({ status: 404, contentType: "application/json", body: JSON.stringify({ error: { code: "not_found" }, discovery: { storeInternal: false } }) });
  });
  await page.route("**/api/products/compare", async (r) => {
    const { barcode, goal } = r.request().postDataJSON() as { barcode: string; goal: Goal };
    const b = LIVE[barcode] as { product: ProductInfo; nutrients: NutrientRecord[] };
    await r.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify(await sampleCompare(b.product, b.nutrients, goal)) });
  });
  await page.route("**/api/ai/**", (r) => r.abort("connectionrefused")); // no paid call → labelled standard text
}
async function blockApi(context: BrowserContext) {
  await context.route("**/api/**", (r) => r.abort("internetdisconnected"));
}

const nav = (page: Page, name: string) => page.getByRole("navigation", { name: "Main sections" }).getByRole("link", { name }).click();
async function find(page: Page, mode: Mode, code: string) {
  await page.goto(mode === "live" ? "/barcode" : "/barcode?fixture=barcode");
  await page.getByLabel(/type the barcode/i).fill(code);
  await page.getByRole("button", { name: "Find" }).click();
}
async function addMember(page: Page, name: string, opts: { self?: boolean; age?: string }) {
  await page.goto("/family");
  await page.getByRole("button", { name: /Add a family member|^Add$/ }).first().click();
  const sheet = page.getByRole("dialog");
  await sheet.getByLabel("Name or nickname").fill(name);
  if (opts.self) await sheet.getByLabel("This is me").check();
  if (opts.age) await sheet.getByRole("radio", { name: opts.age, exact: true }).click();
  await sheet.getByRole("button", { name: "Save" }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
}

async function journey(page: Page, context: BrowserContext, mode: Mode) {
  // 1) Boost → portion chips → teaspoons → allergens / diet / decoder
  await addMember(page, "Asha", { self: true });
  await addMember(page, "Chinnu", { age: "4–8 years" });
  await find(page, mode, "8909106018327");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(/Boost/);
  await page.getByRole("radio", { name: /Half packet/ }).first().click();
  await expect(page.getByTestId("teaspoons")).toContainText("total sugar");
  await page.getByRole("button", { name: "Allergens, diet and ingredients" }).click();
  await expect(page.getByText(/^Milk: /)).toBeVisible();
  await expectNoOverflow(page);

  // 2) Glucon-D → sanity flag (recorded community record; not among the offline samples)
  if (mode === "live") {
    await find(page, mode, "8901542016226");
    await expect(page.getByText("Looks inconsistent — check the packet")).toBeVisible();
    await find(page, mode, "8909106018327");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(/Boost/);
  }

  // 3) Compare alternatives → Why this?
  await nav(page, "Compare");
  await page.getByRole("link", { name: /Alternatives to Boost/ }).click();
  await page.getByRole("button", { name: "Why this?" }).first().click();
  await expect(page.getByText(/records match this category/).first()).toBeVisible();
  await expect(page.locator("main:visible")).not.toContainText(/is the winner|best choice|healthier/i);

  // 4) A/B: Boost vs Dairy Milk
  await page.goto("/compare");
  const slotA = page.locator("div", { has: page.getByText("Product A", { exact: true }) }).last();
  await slotA.getByRole("button", { name: /Use Boost/ }).click();
  const slotB = page.locator("div", { has: page.getByText("Product B", { exact: true }) }).last();
  await slotB.getByRole("button", { name: "Scan or type a barcode" }).click();
  await page.getByLabel(/type the barcode/i).fill("7622202818332");
  await page.getByRole("button", { name: "Find" }).click();
  await expect(page.getByRole("heading", { name: "Side by side" })).toBeVisible();
  await expect(page.getByText(/No overall winner/)).toBeVisible();
  await expectNoOverflow(page);

  // 5) Family: Who is this for? → Add to today → dashboard
  await find(page, mode, "8909106018327");
  const who = page.locator("#who");
  await who.getByRole("button", { name: "Add to Asha’s today" }).click();
  await expect(who.getByText("Added to today")).toBeVisible();
  await nav(page, "Family");
  await expect(page.getByText(/Within their limits|Near a limit|Over a limit/).first()).toBeVisible();
  await page.getByRole("link", { name: /Asha/ }).click();
  await expect(page.getByText(/Under half of the limit|Half to full limit|Over the limit/).first()).toBeVisible();
  await expectNoOverflow(page);

  // 6) Save → reopen with the network OFF (service worker shell + IndexedDB copy)
  await find(page, mode, "8909106018327");
  await page.getByRole("button", { name: /Save on this device/ }).click();
  await expect(page.getByText(/opens offline too/)).toBeVisible();
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => undefined)); // shell + its files precached
  await context.setOffline(true);
  await page.goto("/saved");
  const starred = page.locator("section", { has: page.getByRole("heading", { name: "Starred" }) });
  await starred.getByRole("link", { name: /Boost/ }).click();
  await expect(page.getByText(/Saved copy from/)).toBeVisible();
  await context.setOffline(false);

  // 7) Retail Connect: repeat scan, store code, unknown item → summary → standard summary → card → consent
  await page.goto(mode === "live" ? "/retail" : "/retail?fixture=retail");
  for (const code of ["8909106018327", "8909106018327", "2001000000050", "8901234567890"]) {
    await page.getByPlaceholder("Scan or type barcode").fill(code);
    await page.getByRole("button", { name: "Add", exact: true }).click();
  }
  await expect(page.getByText("Looking up…")).toHaveCount(0, { timeout: 10_000 });
  await page.getByRole("button", { name: "Finish billing" }).click();
  await expect(page.getByRole("heading", { name: "Where the sugar and sodium come from" })).toBeVisible();
  await page.getByRole("button", { name: "Summarise this bill" }).click();
  await expect(page.getByText("Standard summary (AI not available)")).toBeVisible();
  await page.getByRole("button", { name: "Hand to customer to share" }).click();
  await page.getByLabel("Your WhatsApp number").fill(PHONE);
  await page.getByLabel(/I agree to open WhatsApp/).check();
  await page.getByLabel(/Yes, this is my number/).check();
  await context.route("https://wa.me/**", (r) => r.fulfill({ status: 200, body: "ok" }));
  const popup = context.waitForEvent("page");
  await page.locator("a", { hasText: "Open WhatsApp" }).click();
  const wa = await popup;
  expect(wa.url()).toContain(`wa.me/91${PHONE}`);
  await wa.close();
  await expect(page.getByText("WhatsApp opened with your summary.")).toBeVisible();
  await expectNoOverflow(page);

  // 8) Rahasya Connect (sample label: concern needs a product read from the packet)
  await find(page, "offline", "8909106018327");
  await page.getByRole("button", { name: "Report a concern" }).first().click();
  await page.getByRole("button", { name: "I suspect something is wrong" }).click();
  await page.getByRole("button", { name: /misleading nutrition/ }).click();
  await page.getByRole("button", { name: "Next" }).click();
  await page.getByRole("button", { name: "Next" }).click();
  await page.getByLabel("Describe what you noticed").fill("The front says no added sugar.");
  await page.getByLabel("Photos of the packet (optional)").setInputFiles({ name: "label.png", mimeType: "image/png", buffer: Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64") });
  await expect(page.getByRole("img", { name: "label.png" })).toBeVisible();
  await page.getByRole("button", { name: "Write a draft for me" }).click();
  await expect(page.getByText("Standard draft (AI not available)", { exact: false })).toBeVisible();
  await page.getByRole("button", { name: "Copy message" }).click();
  await page.getByRole("button", { name: "Next" }).click();
  await expect(page.getByRole("link", { name: /Open official FSSAI Food Safety Connect/ })).toBeVisible();
  await page.keyboard.press("Escape");

  // 9) Frooti → not found → recovery → type values by hand
  await find(page, mode, "8902579000738");
  await page.getByRole("link", { name: /Type the values from the packet/ }).click();
  await expect(page).toHaveURL(/manual=1/);
  await expectNoOverflow(page);
}

test("@demo DEMO-01 the 9-step journey, live screens (recorded fixtures behind /api)", async ({ page, context }) => {
  test.setTimeout(180_000);
  const errors = watchErrors(page);
  await stubLive(page);
  await journey(page, context, "live");
  // The AI route is refused on purpose (no paid call); that one network error is expected.
  expect(errors.filter((e) => !/Failed to load resource/.test(e))).toEqual([]);
});

test("@demo DEMO-02 the same journey with every /api request blocked (sample records)", async ({ page, context }) => {
  test.setTimeout(180_000);
  const errors = watchErrors(page);
  await blockApi(context);
  await journey(page, context, "offline");
  expect(errors.filter((e) => !/Failed to load resource/.test(e))).toEqual([]);
});
