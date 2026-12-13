// @family — Family Lens journeys (Phase C). Data lives in IndexedDB on the device; each test starts empty.
import { test, expect } from "@playwright/test";
import { expectNoOverflow, openSampleBoost, watchErrors, addToLog, addMember } from "./helpers";

test.describe("@family", () => {
  test("FM-F4 this week: over-limit sentence, top foods collapsed, no swap without the catalogue", async ({ page }) => {
    const errors = watchErrors(page);
    await page.route("**/api/catalogue", (r) => r.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ products: [] }) }));
    await addMember(page, "Ravi", { self: true, sodiumMg: "1" });
    await openSampleBoost(page);
    await addToLog(page, "Ravi");
    await page.goto("/family");
    const week = page.getByRole("region", { name: "This week" });
    await expect(week).toBeVisible();
    const row = week.locator("[data-week-member]").filter({ hasText: "Ravi" });
    await expect(row).toContainText("Ravi: Sodium went over their own limit on 1 of 7 days.");
    await expect(row.getByText(/Most Sodium came from/)).toHaveCount(0); // collapsed
    await row.getByRole("button", { name: "Top foods and more" }).click();
    await expect(row.getByText("Most Sodium came from")).toBeVisible();
    await expect(row.locator("ol li")).toContainText([/Boost/]);
    await expect(row.locator("[data-swap]")).toHaveCount(0);
    await expectNoOverflow(page);
    expect(errors).toEqual([]);
  });

  test("FM-01 add yourself → listed; survives a reload (IndexedDB)", async ({ page }) => {
    await addMember(page, "Asha", { self: true });
    await page.reload();
    await expect(page.getByRole("link", { name: /Asha/ })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Family summary" })).toBeVisible();
  });

  test("FM-02 another adult needs their agreement before saving", async ({ page }) => {
    await page.goto("/family");
    await page.getByRole("link", { name: "Add member" }).click();
    await page.getByLabel(/Full name/).fill("Amma");
    await page.getByRole("button", { name: "Create Profile" }).click();
    await expect(page.getByRole("alert").filter({ hasText: "agreed" })).toBeVisible();
    await page.getByRole("checkbox", { name: /agreed to have their name/ }).check();
    await page.getByRole("button", { name: "Create Profile" }).click();
    await expect(page.getByText("Profile created for Amma")).toBeVisible();
  });

  test("FM-03 product → Who will consume this? → Add to Food Log → member's day shows it with words and %; Undo", async ({ page }) => {
    const errors = watchErrors(page);
    await addMember(page, "Asha", { self: true, age: "34" });
    await openSampleBoost(page);
    await page.getByRole("group", { name: "Who will consume this?" }).getByRole("button", { name: "Asha" }).click();
    await expect(page.getByRole("heading", { name: "Asha’s personal targets" })).toBeVisible();
    await page.getByRole("button", { name: "Add to Food Log" }).click();
    await expect(page.getByText("Added to food log")).toBeVisible();
    await page.getByRole("link", { name: "See Asha’s day" }).click();
    await expect(page).toHaveURL(/\/family\/member/);
    await expect(page.getByText(/Boost/).first()).toBeVisible();
    // Sodium uses the WHO adult limit: icon + words + percent, and the colour note is on screen.
    await expect(page.getByText("WHO adult limit", { exact: false })).toBeVisible();
    await expect(page.getByText(/Under half of the limit|Half to full limit|Over the limit/).first()).toBeVisible();
    await expect(page.getByText("not whether a food is good or bad", { exact: false })).toBeVisible();
    await page.getByRole("button", { name: /Remove Boost/ }).click();
    await expect(page.locator("[data-entry]")).toHaveCount(0);
    await page.getByRole("button", { name: "Undo" }).click();
    await expect(page.getByText(/Boost/).first()).toBeVisible();
    await expectNoOverflow(page);
    expect(errors).toEqual([]);
  });

  test("FM-04 looking at a product never logs anything", async ({ page }) => {
    await addMember(page, "Asha", { self: true });
    await openSampleBoost(page);
    await page.goto("/family");
    await expect(page.getByText("No food logged today").first()).toBeVisible();
  });

  test("FM-05 a personal limit is used and can turn the day red ('Over the limit')", async ({ page }) => {
    await addMember(page, "Ravi", { self: true, sodiumMg: "1" });
    await openSampleBoost(page);
    await addToLog(page, "Ravi");
    await page.goto("/family");
    await page.getByRole("link", { name: /Ravi/ }).click();
    await expect(page.getByText("Your limit").first()).toBeVisible();
    await expect(page.getByText("Over the limit").first()).toBeVisible();
  });

  test("FM-06 a child gets no adult values: 'No reference set'", async ({ page }) => {
    await addMember(page, "Chinnu", { age: "6" });
    await page.getByRole("link", { name: /Chinnu/ }).click();
    await expect(page.getByText("No reference set").first()).toBeVisible();
    await expect(page.getByText("WHO adult limit", { exact: false })).toHaveCount(0);
  });

  test("FM-07 change an entry's portion: amounts are recomputed", async ({ page }) => {
    await addMember(page, "Asha", { self: true });
    await openSampleBoost(page);
    await addToLog(page, "Asha");
    await page.getByRole("link", { name: "See Asha’s day" }).click();
    const entry = page.locator("[data-entry]").filter({ hasText: /Boost/ }).first();
    const before = await entry.locator("ul").innerText();
    await entry.getByRole("button", { name: /Change the portion/ }).click();
    await entry.getByRole("button", { name: "More", exact: true }).click();
    await expect(entry.locator("ul")).not.toHaveText(before);
  });

  test("FM-08 remove one member (confirm) → only that member goes", async ({ page }) => {
    await addMember(page, "Asha", { self: true });
    await addMember(page, "Chinnu", { age: "6" });
    await page.getByRole("link", { name: /Chinnu/ }).click();
    await page.getByRole("link", { name: "Edit", exact: true }).click();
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
    await page.getByRole("button", { name: "Delete all my data" }).click();
    await page.getByRole("alertdialog").getByRole("button", { name: "Delete everything" }).click();
    await expect(page.getByText("0 family member(s)", { exact: false })).toBeVisible();
  });

  test("FM-10 Privacy: export downloads a JSON file with the members", async ({ page }) => {
    await addMember(page, "Asha", { self: true });
    await page.goto("/more/privacy");
    const dl = page.waitForEvent("download");
    await page.getByRole("button", { name: /Export my data/ }).click();
    const file = await dl;
    const text = await (await file.createReadStream()).toArray();
    expect(Buffer.concat(text).toString()).toContain('"name": "Asha"');
  });
});
