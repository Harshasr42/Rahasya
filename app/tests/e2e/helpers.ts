import { expect, type Page } from "@playwright/test";

/** No horizontal overflow at this width (plan: 360, 412 and 1366 px). */
export async function expectNoOverflow(page: Page) {
  const { sw, cw } = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth }));
  expect(sw, "horizontal overflow").toBeLessThanOrEqual(cw);
}

/** Collect console errors and page errors (unhandled rejections) for a test. */
export function watchErrors(page: Page) {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(`pageerror: ${e.message}`));
  page.on("console", (m) => {
    // Third-party frames (Cloudflare Turnstile) log their own noise; only our origin's errors count.
    if (m.type() === "error" && !/challenges\.cloudflare\.com/.test(m.location().url)) errors.push(`console: ${m.text()}`);
  });
  return errors;
}

/** Open the recorded Boost record through the sample barcode flow (offline, no network). */
export async function openSampleBoost(page: Page) {
  await page.goto("/barcode?fixture=barcode");
  await page.getByLabel(/type the barcode/i).fill("8909106018327");
  await page.getByRole("button", { name: "Find" }).click();
  await expect(page).toHaveURL(/\/product$/);
  await expect(page.getByRole("heading", { level: 1 })).toContainText(/Boost/);
}
