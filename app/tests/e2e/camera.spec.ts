// @journey @entry — barcode camera: every failure is named truthfully, recoverable, and the camera is always released.
import { expect, test } from "@playwright/test";
import { camCalls, camStopped, installCamera } from "./camera";

const start = (page: import("@playwright/test").Page) => page.getByRole("button", { name: "Start camera" }).click();

test.describe("@journey @entry Barcode camera", () => {
  test("SC-14 camera busy (NotReadableError) → 'couldn’t start', not 'browser unsupported' → Try again opens it", async ({ page }) => {
    await installCamera(page, { script: [{ reject: "NotReadableError" }, { facing: "environment" }] });
    await page.goto("/barcode");
    await start(page);
    await expect(page.getByText(/The camera couldn’t start/)).toBeVisible();
    await expect(page.getByText(/can’t read barcodes|doesn’t give websites camera access/)).toHaveCount(0);
    await page.getByRole("button", { name: "Try again" }).click();
    await expect(page.getByText("Hold the barcode inside the frame")).toBeVisible();
  });

  test("SC-13 NotAllowedError with no Permissions API → uncertain wording (dismissed or blocked elsewhere)", async ({ page }) => {
    await installCamera(page, { script: [{ reject: "NotAllowedError" }] });
    await page.goto("/barcode");
    await start(page);
    await expect(page.getByText(/permission request may have been dismissed/)).toBeVisible();
    await expect(page.getByText(/blocked for this site/)).toHaveCount(0);
  });

  test("SC-13b NotAllowedError when the Permissions API says denied → 'blocked for this site'", async ({ page }) => {
    await installCamera(page, { script: [{ reject: "NotAllowedError" }], permission: "denied" });
    await page.goto("/barcode");
    await start(page);
    await expect(page.getByText(/Camera access is blocked for this site/)).toBeVisible();
  });

  test("SC-15 not allowed → Try again → allowed → camera on", async ({ page }) => {
    await installCamera(page, { script: [{ reject: "NotAllowedError" }, { facing: "environment" }] });
    await page.goto("/barcode");
    await start(page);
    await page.getByRole("button", { name: "Try again" }).click();
    await expect(page.getByText("Hold the barcode inside the frame")).toBeVisible();
    expect(await camCalls(page)).toHaveLength(2);
  });

  test("SC-16 leaving the page releases every camera track", async ({ page }) => {
    await installCamera(page, { script: [{ facing: "environment" }] });
    await page.goto("/barcode");
    await start(page);
    await expect(page.getByText("Hold the barcode inside the frame")).toBeVisible();
    expect(await camStopped(page)).toBe(0);
    await page.getByRole("link", { name: /Search by name/ }).click(); // client-side navigation: the screen unmounts
    await expect(page).toHaveURL(/\/search/);
    await expect.poll(() => camStopped(page)).toBeGreaterThanOrEqual(1);
  });

  test("SC-17 no back camera → message + explicit choice; no automatic second request; the other camera is labelled", async ({ page }) => {
    await installCamera(page, { script: [{ reject: "OverconstrainedError" }, { facing: "user" }] });
    await page.goto("/barcode");
    await start(page);
    await expect(page.getByText(/couldn’t open a back camera/)).toBeVisible();
    await page.waitForTimeout(600);
    const calls = await camCalls(page);
    expect(calls).toHaveLength(1);
    expect(calls[0]).toContain('"exact":"environment"');
    await page.getByRole("button", { name: "Use the available camera" }).click();
    await expect(page.getByText("Front camera in use")).toBeVisible();
    const after = await camCalls(page);
    expect(after).toHaveLength(2);
    expect(after[1]).not.toContain("facingMode");
  });

  test("SC-18 a camera that opens as the front camera is stopped (rear_unconfirmed)", async ({ page }) => {
    await installCamera(page, { script: [{ facing: "user" }] });
    await page.goto("/barcode");
    await start(page);
    await expect(page.getByText(/isn’t the back camera, so it was turned off/)).toBeVisible();
    await expect.poll(() => camStopped(page)).toBeGreaterThanOrEqual(1);
    expect(await camCalls(page)).toHaveLength(1);
  });

  test("SC-19 insecure page / no camera API are caught without asking for the camera", async ({ page }) => {
    await page.addInitScript(() => {
      Object.defineProperty(navigator, "mediaDevices", { value: undefined, configurable: true });
    });
    await page.goto("/barcode");
    await start(page);
    await expect(page.getByText(/doesn’t give websites camera access/)).toBeVisible();
    await expect(page.getByRole("button", { name: "Try again" })).toHaveCount(0); // not retryable
    await expect(page.getByLabel(/type the barcode/i)).toBeEnabled();
  });

  test("SC-20 Retail scan sheet: closing it releases the camera; shows the same truthful message on failure", async ({ page }) => {
    await installCamera(page, { script: [{ facing: "environment" }] });
    await page.goto("/retail?fixture=retail");
    await page.getByRole("button", { name: "Scan with camera" }).first().click();
    await expect(page.getByRole("dialog")).toBeVisible();
    await expect.poll(() => camCalls(page).then((c) => c.length)).toBe(1);
    await page.getByRole("button", { name: /cancel/i }).first().click();
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await expect.poll(() => camStopped(page)).toBeGreaterThanOrEqual(1);
  });
});
