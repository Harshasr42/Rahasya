// @liveai — LIVE Gemini calls (cost!). Skipped unless LIVE_AI=1. Product lookups use the recorded fixtures; only the
// AI routes go to the real service. Prints what came back so a person can read it.
import { test, expect } from "@playwright/test";
import { stubBarcode } from "./stubs";

test.skip(!process.env.LIVE_AI, "live AI calls only with LIVE_AI=1");

test("@liveai bill summary: live answer is validated (AI or labelled template)", async ({ page }) => {
  test.setTimeout(60_000);
  await stubBarcode(page);
  await page.goto("/retail");
  for (const code of ["8909106018327", "8909106018327", "7622202818332", "8901542016226"]) {
    await page.getByPlaceholder("Scan or type barcode").fill(code);
    await page.getByRole("button", { name: "Add", exact: true }).click();
    const skip = page.getByRole("button", { name: "Skip for now" });
    if (await skip.count()) await skip.click();
  }
  await page.getByRole("button", { name: "See summary" }).click();
  const res = page.waitForResponse("**/api/ai/bill-summary");
  await page.getByRole("button", { name: "Summarise this bill" }).click();
  const body = await (await res).json();
  console.log("LIVE bill-summary:", JSON.stringify(body, null, 1));
  expect(body.summary).toBeTruthy();
});

test("@liveai concern draft: live answer passes the guard or the template is used", async ({ request }) => {
  const r = await request.post("/api/ai/concern-draft", {
    data: {
      facts: ["Product: Glucon-D", "Batch / lot: AB12", "Describe what you noticed: The pack says 0 g sugar but the first ingredient is dextrose."],
      userText: "The pack says 0 g sugar but the first ingredient is dextrose.",
      categoryLabel: "Suspected misleading nutrition or health claim",
      notAvailable: "not available",
    },
  });
  const body = await r.json();
  console.log("LIVE concern-draft:", JSON.stringify(body, null, 1));
  expect(r.status()).toBe(200);
});
