// @entry T6 — moving between the three entry methods: the camera is released each time, the typed barcode
// survives, and a search never leaks into another screen. (Offline per screen: SC-09 barcode, SE-11 search.)
import { expect, test } from "@playwright/test";
import { camCalls, camStopped, installCamera } from "./camera";

test("@entry SW-01 barcode → search → back: camera released, typed digits kept; photo screen holds no camera", async ({ page }) => {
  await installCamera(page, { script: [{ facing: "environment" }] });
  await page.route("**/api/products/search**", (r) =>
    r.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ products: [], hasMore: false }) }),
  );
  await page.goto("/barcode");
  await page.getByLabel(/barcode number/i).fill("890910601");
  await page.getByRole("button", { name: "Start camera" }).click();
  await expect(page.getByText("Hold the barcode inside the frame")).toBeVisible();

  await page.getByRole("link", { name: /Search by name/ }).click();
  await expect(page).toHaveURL(/\/search/);
  await expect.poll(() => camStopped(page)).toBe(1);

  await page.goBack();
  await expect(page).toHaveURL(/\/barcode/);
  await expect(page.getByLabel(/barcode number/i)).toHaveValue("890910601");
  expect(await camCalls(page)).toHaveLength(1); // coming back never re-opens the camera by itself

  await page.getByRole("link", { name: /Photograph/ }).first().click();
  await expect(page).toHaveURL(/\/scan/);
  expect(await camCalls(page)).toHaveLength(1); // the photo screen uses the OS camera input, not getUserMedia
});
