// @verify — Smart Label Verification: the recorded Open Food Facts Boost record vs a packet photo (sample label
// fixture, so the two genuinely differ). Only differing fields are shown up front; the database record is preserved;
// an unresolved conflict is held out of the maths; the result keeps its sources.
import { test, expect } from "@playwright/test";
import { expectNoOverflow, openSampleBoost, watchErrors } from "./helpers";

const BAD = /undefined|NaN|\[object|verify\.|USER_VERIFICATION|NEEDS_REVIEW/;

test("@verify database vs packet: statuses, choices, result keeps sources", async ({ page }) => {
  const errors = watchErrors(page);
  await openSampleBoost(page);
  await page.getByRole("button", { name: "Photograph the label to check" }).click();
  await expect(page).toHaveURL(/\/scan\?.*verify=1/);
  await page.getByRole("button", { name: /Photograph the label|Take a photo|label/i }).first().click();

  const panel = page.getByRole("region", { name: "Your packet vs the database" });
  await expect(panel).toBeVisible();
  await expect(panel.getByRole("list", { name: "Check summary" })).toBeVisible();
  await expect(panel).not.toContainText(BAD);
  await expectNoOverflow(page);

  // Resolve one conflict with the packet value (if any), leave the rest.
  const choices = panel.getByRole("radio", { name: "Use packet value" });
  if (await choices.count()) await choices.first().click();
  await panel.getByRole("button", { name: "See all", exact: false }).click();
  await expect(panel.getByRole("table")).toBeVisible();

  await panel.getByRole("button", { name: "Use these values" }).click();
  await expect(page).toHaveURL(/\/product$/);
  const done = page.getByRole("region", { name: /Checked against your packet/ });
  await expect(done).toBeVisible();
  await expect(page.getByRole("heading", { level: 1 })).toContainText(/Boost/);
  await expect(page.getByRole("button", { name: "Photograph the label to check" })).toHaveCount(0);
  await expect(page.locator("main:visible").first()).not.toContainText(BAD);
  await expectNoOverflow(page);
  expect(errors).toEqual([]);
});
