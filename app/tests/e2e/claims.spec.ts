// @claims — T1 packet text, T3 claim check (collapsed, on the product page) with a pre-filled Rahasya Connect concern,
// and F2 today-so-far + this portion vs the member's own cited limit. Sample fixtures only: nothing is read or sent.
// The sample pack claims "Low fat" while its own table gives 20 g fat per 100 g (FSSAI Schedule I: low fat ≤ 3 g/100 g).
import { expect, test, type Page } from "@playwright/test";
import { addMember, expectNoOverflow, makePhoto, openSampleBoost, watchErrors } from "./helpers";

async function sampleLabel(page: Page, fixture: "clear" | "partial") {
  await page.goto(`/scan?fixture=${fixture}`);
  const [fc] = await Promise.all([page.waitForEvent("filechooser"), page.getByRole("button", { name: /Upload from Gallery/ }).click()]);
  await fc.setFiles(await makePhoto(page));
  await page.getByRole("button", { name: "Extract Nutrition Information" }).click();
  await expect(page.getByRole("heading", { name: "Extracted nutrition" })).toBeVisible();
}

test.describe("@claims", () => {
  test("CL-01 a claim that doesn't match the label: Check the packet, the printed value, the citation, a pre-filled concern", async ({ page }) => {
    const errors = watchErrors(page);
    await sampleLabel(page, "clear");
    await page.getByRole("button", { name: "Confirm Nutrition Details" }).click();
    await page.getByRole("link", { name: "Open Portion Calculator" }).click();

    const card = page.getByTestId("claim-check");
    await expect(card.getByRole("heading", { name: "Claims on the pack" })).toBeVisible();
    await expect(card).toContainText("Claims that don’t match the label’s own table: 1.");
    // Collapsed by default: the details open on one tap.
    await expect(card.locator("[data-claim]")).toHaveCount(0);
    await card.getByRole("button", { name: "See each claim (2)" }).click();
    const low = card.locator("[data-claim]").filter({ hasText: "Low fat" });
    await expect(low).toHaveAttribute("data-claim", "does_not_match_label");
    await expect(low).toContainText("Check the packet");
    await expect(low).toContainText("Total fat: the label gives 20 g per 100 g; this claim needs at most 3 g.");
    await expect(low).toContainText("Source: FSSAI (Advertising and Claims) Regulations, 2018, Schedule I, 2, Fat — Low");
    const protein = card.locator("[data-claim]").filter({ hasText: "Source of protein" });
    await expect(protein).toHaveAttribute("data-claim", "cannot_check");
    await expect(protein).not.toContainText("Report this claim");
    await expectNoOverflow(page);

    await low.getByRole("button", { name: "Report this claim" }).click();
    const sheet = page.getByRole("dialog", { name: "Report a concern" });
    await expect(sheet).toContainText("Suspected misleading nutrition or health claim");
    await sheet.getByRole("button", { name: "Next" }).click();
    await sheet.getByRole("button", { name: "Next" }).click();
    await expect(sheet.getByLabel("Describe what you noticed")).toHaveValue(/^The pack says “Low fat”\. Its own nutrition table gives Total fat 20 g per 100 g\./);
    expect(errors).toEqual([]);
  });

  test("CL-02 packet text that couldn't be read says Check the packet, never a guess", async ({ page }) => {
    await sampleLabel(page, "partial");
    const pack = page.getByTestId("pack-text");
    await expect(pack).toContainText("Some text couldn’t be read clearly. Check it on the packet.");
    await pack.getByRole("button", { name: /Also read from the packet/ }).click();
    await expect(pack).toContainText("Ingredients");
    await expect(pack).toContainText("Check the packet");
    await expect(pack).toContainText("Green (vegetarian)");
    await expectNoOverflow(page);
  });

  test("CL-03 F2: this portion vs own limit with its source; after logging, today + this portion", async ({ page }) => {
    await addMember(page, "Ravi", { self: true, sodiumMg: "1" });
    await openSampleBoost(page);
    await page.getByRole("group", { name: "Who will consume this?" }).getByRole("button", { name: "Ravi" }).click();
    const sodium = page.getByTestId("member-targets").locator('[data-limit="sodium"]');
    await expect(sodium).toContainText(/This portion: .*\. Nothing logged today\./);
    await expect(sodium).toContainText("Source: own limit");
    await expect(sodium).toHaveAttribute("data-over", "true");
    // Ravi is already chosen above (addToLog would tap him again and clear the choice).
    await page.getByRole("button", { name: "Add to Food Log" }).click();
    await expect(page.getByText("Added to food log")).toBeVisible();
    await openSampleBoost(page);
    // The choice of member is remembered; tap only if it was not.
    const ravi = page.getByRole("group", { name: "Who will consume this?" }).getByRole("button", { name: "Ravi" });
    if ((await ravi.getAttribute("aria-pressed")) !== "true") await ravi.click();
    await expect(page.getByTestId("member-targets").locator('[data-limit="sodium"]')).toContainText(/today \+ .* this portion = /);
  });
});
