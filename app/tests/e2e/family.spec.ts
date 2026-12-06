// @family — Family Lens journeys (Phase C). Data lives in IndexedDB on the device; each test starts empty.
import { test, expect, type Page } from "@playwright/test";
import { expectNoOverflow, openSampleBoost, watchErrors } from "./helpers";

async function addMember(page: Page, name: string, opts: { self?: boolean; age?: string; sodiumMg?: string; consent?: boolean } = {}) {
  await page.goto("/family");
  const btn = page.getByRole("button", { name: /Add a family member|^Add$/ }).first();
  await btn.click();
  const sheet = page.getByRole("dialog");
  await sheet.getByLabel("Name or nickname").fill(name);
  if (opts.self) await sheet.getByLabel("This is me").check();
  if (opts.age) await sheet.getByRole("radio", { name: opts.age, exact: true }).click();
  if (opts.sodiumMg) await sheet.getByLabel(/Sodium limit/).fill(opts.sodiumMg);
  if (opts.consent) await sheet.getByRole("checkbox", { name: /agreed to have their name/ }).check();
  await sheet.getByRole("button", { name: "Save" }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.getByRole("link", { name: new RegExp(name) })).toBeVisible();
}

test.describe("@family", () => {
  test("FM-01 add yourself → listed; survives a reload (IndexedDB)", async ({ page }) => {
    await addMember(page, "Asha", { self: true });
    await page.reload();
    await expect(page.getByRole("link", { name: /Asha/ })).toBeVisible();
    await expect(page.getByText("Saved on this device", { exact: false })).toBeVisible();
  });

  test("FM-02 another adult needs their agreement before saving", async ({ page }) => {
    await page.goto("/family");
    await page.getByRole("button", { name: "Add a family member" }).click();
    const sheet = page.getByRole("dialog");
    await sheet.getByLabel("Name or nickname").fill("Amma");
    await sheet.getByRole("button", { name: "Save" }).click();
    await expect(sheet.getByRole("alert")).toContainText("agreed");
    await sheet.getByRole("checkbox", { name: /agreed to have their name/ }).check();
    await sheet.getByRole("button", { name: "Save" }).click();
    await expect(page.getByRole("link", { name: /Amma/ })).toBeVisible();
  });

  test("FM-03 product → Who is this for? → Add to today → member's day shows it with words and %; Undo", async ({ page }) => {
    const errors = watchErrors(page);
    await addMember(page, "Asha", { self: true });
    await openSampleBoost(page);
    const who = page.locator("#who");
    await expect(who.getByRole("heading", { name: "Who is this for?" })).toBeVisible();
    await expect(who.getByText(/With this, today/).first()).toBeVisible();
    await who.getByRole("button", { name: "Add to Asha’s today" }).click();
    await expect(who.getByText("Added to today")).toBeVisible();
    await who.getByRole("link", { name: "See Asha’s day" }).click();
    await expect(page).toHaveURL(/\/family\/member/);
    await expect(page.getByText(/Boost/).first()).toBeVisible();
    // Sodium uses the WHO adult limit: icon + words + percent, and the colour note is on screen.
    await expect(page.getByText("WHO adult limit", { exact: false })).toBeVisible();
    await expect(page.getByText(/Under half of the limit|Half to full limit|Over the limit/).first()).toBeVisible();
    await expect(page.getByText("not whether a food is good or bad", { exact: false })).toBeVisible();
    await page.getByRole("button", { name: /Remove Boost/ }).click();
    await expect(page.getByText(/Nothing added for today yet/)).toBeVisible();
    await page.getByRole("button", { name: "Undo" }).click();
    await expect(page.getByText(/Boost/).first()).toBeVisible();
    await expectNoOverflow(page);
    expect(errors).toEqual([]);
  });

  test("FM-04 looking at a product never logs anything", async ({ page }) => {
    await addMember(page, "Asha", { self: true });
    await openSampleBoost(page);
    await page.goto("/family");
    await expect(page.getByText("Nothing added today")).toBeVisible();
  });

  test("FM-05 a personal limit is used and can turn the day red ('Over the limit')", async ({ page }) => {
    await addMember(page, "Ravi", { self: true, sodiumMg: "1" });
    await openSampleBoost(page);
    await page.locator("#who").getByRole("button", { name: "Add to Ravi’s today" }).click();
    await expect(page.locator("#who").getByText("Added to today")).toBeVisible();
    await page.goto("/family");
    await page.getByRole("link", { name: /Ravi/ }).click();
    await expect(page.getByText("Your limit").first()).toBeVisible();
    await expect(page.getByText("Over the limit").first()).toBeVisible();
  });

  test("FM-06 a child gets no adult values: 'No reference set'", async ({ page }) => {
    await addMember(page, "Chinnu", { age: "4–8 years" });
    await page.getByRole("link", { name: /Chinnu/ }).click();
    await expect(page.getByText("No limits set for this person yet", { exact: false })).toBeVisible();
    await expect(page.getByText("WHO adult limit", { exact: false })).toHaveCount(0);
  });

  test("FM-07 change an entry's portion: amounts are recomputed", async ({ page }) => {
    await addMember(page, "Asha", { self: true });
    await openSampleBoost(page);
    await page.locator("#who").getByRole("button", { name: "Add to Asha’s today" }).click();
    await page.locator("#who").getByRole("link", { name: "See Asha’s day" }).click();
    const entry = page.locator("li", { has: page.getByText(/^Boost/) }).first();
    const before = await entry.locator("p").last().textContent();
    await entry.getByRole("button", { name: /more/i }).click();
    await expect(entry.locator("p").last()).not.toHaveText(before ?? "");
  });

  test("FM-08 remove one member (confirm) → only that member goes", async ({ page }) => {
    await addMember(page, "Asha", { self: true });
    await addMember(page, "Chinnu", { age: "4–8 years" });
    await page.getByRole("link", { name: /Chinnu/ }).click();
    await page.getByRole("button", { name: "Edit" }).click();
    await page.getByRole("button", { name: "Remove this person" }).click();
    await page.getByRole("alertdialog").getByRole("button", { name: "Remove" }).click();
    await expect(page).toHaveURL(/\/family$/);
    await expect(page.getByRole("link", { name: /Chinnu/ })).toHaveCount(0);
    await expect(page.getByRole("link", { name: /Asha/ })).toBeVisible();
  });

  test("FM-09 Privacy: delete all family data (confirm) empties the device", async ({ page }) => {
    await addMember(page, "Asha", { self: true });
    await page.goto("/more/privacy");
    await expect(page.getByText("1 family member(s)", { exact: false })).toBeVisible();
    await page.getByRole("button", { name: "Delete all family data" }).click();
    await page.getByRole("alertdialog").getByRole("button", { name: "Delete everything" }).click();
    await expect(page.getByText("0 family member(s)", { exact: false })).toBeVisible();
  });

  test("FM-10 Privacy: export downloads a JSON file with the members", async ({ page }) => {
    await addMember(page, "Asha", { self: true });
    await page.goto("/more/privacy");
    const dl = page.waitForEvent("download");
    await page.getByRole("button", { name: /Export as a file/ }).click();
    const file = await dl;
    const text = await (await file.createReadStream()).toArray();
    expect(Buffer.concat(text).toString()).toContain('"name": "Asha"');
  });
});
