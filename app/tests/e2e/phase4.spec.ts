// @phase4 — log food, see the same totals on Tracking, Family and Home, share and report, privacy. Device-only: no
// test here reaches Supabase or an AI provider.
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { addMember, expectNoOverflow, openSampleBoost, watchErrors } from "./helpers";

async function logHomemade(page: Page, food: string, values: Record<string, string>) {
  await page.getByRole("tab", { name: "Homemade" }).click();
  await page.getByLabel("Food name").fill(food);
  for (const [label, v] of Object.entries(values)) await page.getByLabel(label).fill(v);
  await page.getByRole("button", { name: "Add to Food Log" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Confirm & Log" }).click();
}

test.describe("@phase4", () => {
  test("P4-01 homemade food is logged only after confirmation; totals agree on Tracking, Family and Home", async ({ page }) => {
    const errors = watchErrors(page);
    await addMember(page, "Asha", { self: true, sodiumMg: "2000" });
    await page.goto("/log");
    await page.getByRole("radio", { name: "Asha" }).click();
    await logHomemade(page, "Dal", { "Sodium (mg)": "280", "Added sugars (g)": "0" });
    await expect(page.getByText("Dal added to Asha’s food log")).toBeVisible();
    // The same food, portion and minute again: no second entry.
    await page.getByRole("button", { name: "Add to Food Log" }).click();
    await page.getByRole("dialog").getByRole("button", { name: "Confirm & Log" }).click();
    await expect(page.getByText("Already logged", { exact: false })).toBeVisible();

    await page.goto("/tracking");
    await expect(page.locator("[data-entry]")).toHaveCount(1);
    await expect(page.locator('[data-nutrient="sodium"]')).toContainText("280 mg");
    await expect(page.locator('[data-nutrient="added_sugars"]')).toContainText("0 g"); // a real zero stays
    await expect(page.locator('[data-nutrient="protein"]')).toContainText("no value");
    await expectNoOverflow(page);
    await page.goto("/family");
    await expect(page.getByRole("link", { name: /Asha/ })).toContainText("280 mg");
    await page.goto("/");
    await expect(page.locator("section[aria-labelledby=nutrition-heading]")).toContainText("280 mg");
    expect(errors).toEqual([]);
  });

  test("P4-02 share preview in English and Kannada carries no family data; report opens Rahasya Connect", async ({ page }) => {
    await addMember(page, "Asha", { self: true });
    await openSampleBoost(page);
    await page.getByRole("group", { name: "Who will consume this?" }).getByRole("button", { name: "Asha" }).click();
    await page.getByRole("button", { name: "Share on WhatsApp" }).click();
    const preview = page.locator("[data-share-preview]");
    await expect(preview).toContainText("Boost");
    await expect(preview).not.toContainText("Asha");
    await page.getByRole("radio", { name: "ಕನ್ನಡ" }).click();
    await expect(preview).toContainText(/[\u0C80-\u0CFF]/);
    await expect(page.getByRole("link", { name: "Open WhatsApp" })).toHaveAttribute("href", /^https:\/\/wa\.me\/\?text=/);
    await page.keyboard.press("Escape");
    await page.getByRole("button", { name: "Report a label problem" }).click();
    await expect(page.getByRole("dialog")).toContainText("What would you like to do?");
  });

  test("P5-01 header: profile opens your own profile, the bell opens reminders", async ({ page }) => {
    await page.goto("/");
    await page.getByRole("link", { name: "My profile" }).click();
    await expect(page).toHaveURL(/\/family\/add\?self=1$/); // no "This is me" profile yet
    await page.goto("/");
    await page.getByRole("link", { name: /^Reminders/ }).click();
    await expect(page).toHaveURL(/\/notifications$/);
    await expect(page.getByRole("link", { name: /Add your profile/ })).toBeVisible();
  });

  test("P4-03 the header More button reaches More, Retail Connect and Privacy", async ({ page }) => {
    await page.goto("/");
    await page.getByRole("link", { name: "More", exact: true }).click();
    await expect(page).toHaveURL(/\/more$/);
    await expect(page.getByRole("link", { name: /Retail Connect/ })).toBeVisible();
    await page.getByRole("link", { name: /Privacy/ }).click();
    await expect(page.getByRole("button", { name: "Export my data (JSON)" })).toBeVisible();
  });

  for (const lang of ["en", "kn"] as const) {
    test(`P4-04 new screens: no serious accessibility problem or sideways scroll (${lang})`, async ({ page }) => {
      await page.addInitScript((l) => localStorage.setItem("rahasya.lang", l), lang);
      for (const url of ["/family", "/family/add", "/log", "/tracking", "/more/privacy", "/more", "/notifications"]) {
        await page.goto(url);
        await expect(page.locator("main")).toBeVisible();
        await expect(page.locator("[aria-busy=true]")).toHaveCount(0);
        await expectNoOverflow(page);
        const found = (await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa"]).analyze()).violations.filter((v) => v.impact === "serious" || v.impact === "critical");
        expect(found.map((v) => `${url} ${v.id} ${v.nodes[0]?.target}`)).toEqual([]);
      }
    });
  }
});
