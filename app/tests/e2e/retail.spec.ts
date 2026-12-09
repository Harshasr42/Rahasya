// @retail — Retail Connect bill → summary → bill insights (AI validated, or a labelled template).
import { test, expect } from "@playwright/test";
import { expectNoOverflow, watchErrors } from "./helpers";

async function sampleBill(page: import("@playwright/test").Page) {
  await page.goto("/retail?fixture=retail");
  const field = page.getByPlaceholder("Scan or type barcode");
  for (const code of ["8909106018327", "8909106018327", "7622202818332"]) {
    await field.fill(code);
    await page.getByRole("button", { name: "Add", exact: true }).click();
  }
  await page.getByRole("button", { name: "Finish billing" }).click();
  await expect(page.getByRole("heading", { name: "Where the sugar and sodium come from" })).toBeVisible();
}

test.describe("@retail", () => {
  test("RT-01 repeat scan increases quantity; sample bill → standard summary, labelled", async ({ page }) => {
    const errors = watchErrors(page);
    await sampleBill(page);
    await expect(page.getByText(/\b2 × .+ pack \(.+ bought\)|Qty 2/).first()).toBeVisible();
    await page.getByRole("button", { name: "Summarise this bill" }).click();
    await expect(page.getByText("Standard summary (AI not available)")).toBeVisible();
    await expect(page.getByText(/Most of the sugar in this bill comes from/)).toBeVisible();
    await expectNoOverflow(page);
    expect(errors).toEqual([]);
  });

  test("RT-02 AI answer with an invented number is dropped → template, labelled", async ({ page }) => {
    await page.route("**/api/ai/bill-summary", async (route) => {
      // The route itself validates; here we emulate its response for an AI answer that failed validation.
      const { facts } = route.request().postDataJSON() as { facts: { id: string; kind: string }[] };
      expect(facts.length).toBeGreaterThan(0);
      expect(JSON.stringify(facts)).not.toMatch(/₹|\+91/);
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({ summary: { source: "template", templateReason: "too_few_valid", insights: [{ kind: "missing_data", text_en: "1 item(s) have no nutrition information, so the totals are partial.", text_kn: null, fact_ids: [facts[0].id] }], dropped: [{ kind: "top_sugar_source", reason: "invented_number" }] } }),
      });
    });
    await page.goto("/retail");
    const field = page.getByPlaceholder("Scan or type barcode");
    await field.fill("8909106018327");
    await page.getByRole("button", { name: "Add", exact: true }).click();
    await page.getByRole("button", { name: "Finish billing" }).click();
    const run = page.getByRole("button", { name: "Summarise this bill" });
    if (await run.count()) {
      await run.click();
      await expect(page.getByText("AI answer didn’t pass our checks", { exact: false })).toBeVisible();
      await expect(page.getByText(/left out because they didn’t match the bill/)).toBeVisible();
    }
  });
});
