// @rahasya Rahasya Connect: evidence photos stay on the device; draft from facts (AI stubbed — no paid call) is
// labelled and editable; copy; official portal; never "submitted".
import { test, expect } from "@playwright/test";
import { expectNoOverflow, openSampleBoost, watchErrors } from "./helpers";

// 1×1 PNG
const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64");

// Rahasya Connect is kept in the code (unit-tested) but is not in the approved visible design (Phase 2 brief, T7).
test.skip("RC-01 evidence photo kept on device → draft (template when AI unavailable) → edit → copy → portal, never submitted @rahasya", async ({ page, context }) => {
  const errors = watchErrors(page);
  await context.grantPermissions(["clipboard-read", "clipboard-write"]).catch(() => undefined);
  const uploads: string[] = [];
  page.on("request", (r) => r.method() === "POST" && !r.url().includes("/api/ai/concern-draft") && uploads.push(r.url()));
  let sent: Record<string, unknown> | null = null;
  await page.route("**/api/ai/concern-draft", async (route) => {
    sent = route.request().postDataJSON();
    await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ draft: "To the Food Safety Officer,\n\nBatch / lot: AB12", source: "template", reason: "not_configured" }) });
  });
  await openSampleBoost(page);
  await page.getByRole("button", { name: "Report a concern" }).first().click();
  await page.getByRole("button", { name: "I suspect something is wrong" }).click();
  await page.getByRole("button", { name: /misleading nutrition/ }).click();
  await page.getByRole("button", { name: "Next" }).click();
  await page.getByRole("button", { name: "Next" }).click();
  await page.getByLabel("Batch / lot").fill("AB12");
  await page.getByLabel("Describe what you noticed").fill("The front says no added sugar.");
  await page.getByLabel("Photos of the packet (optional)").setInputFiles({ name: "label.png", mimeType: "image/png", buffer: PNG });
  await expect(page.getByRole("img", { name: "label.png" })).toBeVisible();
  await page.getByRole("button", { name: "Write a draft for me" }).click();
  await expect(page.getByText("Standard draft (AI not available)", { exact: false })).toBeVisible();
  const box = page.getByLabel(/Your message — edit it freely/);
  await box.fill("My own words. Batch AB12.");
  await page.getByRole("button", { name: "Copy message" }).click();
  expect(sent).not.toBeNull();
  expect(JSON.stringify(sent)).not.toMatch(/image|png|base64|members|allergen/i);
  expect(uploads).toEqual([]); // the photo never left the page
  await page.getByRole("button", { name: "Next" }).click();
  await expect(page.getByRole("link", { name: /Open official FSSAI Food Safety Connect/ })).toHaveAttribute("href", /^https:\/\//);
  await expect(page.locator("body")).not.toContainText(/\bsubmitted\b/i);
  await expectNoOverflow(page);
  expect(errors).toEqual([]);
});
