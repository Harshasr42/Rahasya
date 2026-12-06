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
  const nut = page.getByRole("listitem").filter({ has: page.getByRole("heading", { name: "Nutrition information panel" }) });
  const [fc] = await Promise.all([page.waitForEvent("filechooser"), nut.getByRole("button", { name: "Choose from gallery" }).click()]);
  await fc.setFiles(photo);
  await expect(nut.getByRole("img")).toBeVisible();
  await page.getByRole("button", { name: "Use these photos" }).click();
}
