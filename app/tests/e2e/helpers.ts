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

/** The product's name on Calculate Portion (the h1 is the screen title). */
export const productName = (page: Page) => page.locator("[data-product-name]");

/** Calculate Portion: pick who will consume it, then "Add to Food Log". */
export async function addToLog(page: Page, name: string) {
  await page.getByRole("group", { name: "Who will consume this?" }).getByRole("button", { name }).click();
  await page.getByRole("button", { name: "Add to Food Log" }).click();
  await expect(page.getByText("Added to food log")).toBeVisible();
}

/** Open the recorded Boost record through the sample barcode flow (offline, no network). */
export async function openSampleBoost(page: Page) {
  await page.goto("/barcode?fixture=barcode");
  await page.getByLabel(/type the barcode/i).fill("8909106018327");
  await page.getByRole("button", { name: "Find" }).click();
  await expect(page).toHaveURL(/\/product$/);
  await expect(productName(page)).toContainText(/Boost/);
}

/** A real, decodable, sharp JPEG (noise) made in the page: passes the photo checks without any warning. */
export async function makePhoto(page: Page): Promise<{ name: string; mimeType: string; buffer: Buffer }> {
  const b64 = await page.evaluate(() => {
    const c = document.createElement("canvas");
    c.width = 1000;
    c.height = 800;
    const ctx = c.getContext("2d")!;
    const d = ctx.createImageData(c.width, c.height);
    for (let i = 0; i < d.data.length; i += 4) {
      d.data[i] = d.data[i + 1] = d.data[i + 2] = 40 + Math.floor(Math.random() * 170);
      d.data[i + 3] = 255;
    }
    ctx.putImageData(d, 0, 0);
    return c.toDataURL("image/jpeg", 0.9).split(",")[1];
  });
  return { name: "label.jpg", mimeType: "image/jpeg", buffer: Buffer.from(b64, "base64") };
}

/** Sample-mode label photo flow: choose a photo for the nutrition panel, then "Use these photos". */
export async function photographLabelInSampleMode(page: Page) {
  const photo = await makePhoto(page);
  const [fc] = await Promise.all([page.waitForEvent("filechooser"), page.getByRole("button", { name: /Upload from Gallery/ }).click()]);
  await fc.setFiles(photo);
  await page.getByRole("button", { name: "Extract Nutrition Information" }).click();
}
