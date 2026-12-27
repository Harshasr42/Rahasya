// @journey @retail @retailfamily — the customer's page: the shop's QR → /basket → what matters for my family → save or share.
// The product lookup and the private link are stubbed: e2e has no database.
import { test, expect, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { readFileSync } from "node:fs";
import path from "node:path";
import { prepareZXingModule, readBarcodes } from "zxing-wasm/reader";
import { addMember, counterAdd, expectNoOverflow, watchErrors } from "./helpers";
import { LIVE } from "./stubs";

const TOKEN = "A".repeat(43);
const none = { energy: null, protein: null, total_sugars: null, added_sugars: null, saturated_fat: null, trans_fat: null, sodium: null, fibre: null };
const card = {
  store: "RAHASYA Demo Mart",
  facts: [
    { id: "f1", kind: "item_amount", item: "Boost sachet", nutrientId: "total_sugars", value: "9.5", unit: "g", display: "9.5 g", qty: 2 },
    { id: "f2", kind: "item_amount", item: "Cadbury Dairy Milk", nutrientId: "total_sugars", value: "24", unit: "g", display: "24 g", qty: 1 },
    { id: "f3", kind: "item_amount", item: "Boost sachet", nutrientId: "sodium", value: "60", unit: "mg", display: "60 mg", qty: 2 },
    { id: "f4", kind: "missing", item: "Loose chikki", nutrientId: null },
  ],
  basket: [
    { name: "Boost sachet", qty: 2, kind: "treat", ref: null, code: "8909106018327", ing: "Malt extract, sugar, cocoa solids", amounts: { ...none, sodium: "0.03", total_sugars: "4.7" } },
    { name: "Cadbury Dairy Milk", qty: 1, kind: "treat", ref: null, code: "7622202818332", ing: "Sugar, milk solids, cocoa butter", amounts: { ...none, sodium: "0.05", total_sugars: "24" } },
  ],
};

type Kind = "found" | "none" | "busy";
/** Answers the lookup from recorded records; `kind` may change per call. Returns every request body it got. */
async function stubBatch(page: Page, kind: (code: string, call: number) => Kind = () => "found") {
  const bodies: string[] = [];
  await page.route("**/api/products/batch", (route) => {
    const body = route.request().postData() ?? "";
    bodies.push(body);
    const results = (JSON.parse(body) as { codes: string[] }).codes.map((code) => {
      const k = RECORDS[code] ? kind(code, bodies.length) : "none";
      return k === "found" ? { code, k, body: RECORDS[code] } : { code, k };
    });
    return route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ results }) });
  });
  return bodies;
}
const BOOST = "8909106018327";
const DAIRY = "7622202818332";
const FROOTI = "8902579000738";
// The recorded Dairy Milk entry lists no ingredients; the tests need one that does.
const RECORDS: Record<string, unknown> = { ...LIVE, [DAIRY]: { ...(LIVE[DAIRY] as object), ingredients: "Sugar, milk solids, cocoa butter" } };
const fits = (page: Page, k: string) => page.locator(`[data-fit=${k}]`);
async function readQr(page: Page): Promise<string> {
  const shot = await page.locator("[data-qr] img").screenshot();
  await prepareZXingModule({ overrides: { wasmBinary: new Uint8Array(readFileSync(path.resolve(__dirname, "../../public/vendor/zxing_reader-3.1.8.wasm"))).buffer }, fireImmediately: true });
  const [hit] = await readBarcodes(new Uint8Array(shot), { formats: ["QRCode"] });
  expect(hit?.text, "the QR on screen can be read").toBeTruthy();
  return hit.text;
}
const audit = async (page: Page, name: string, project: string) => {
  await page.waitForTimeout(1200); // the one-time entrance
  await expectNoOverflow(page);
  await page.screenshot({ path: path.resolve(__dirname, `../../../testdata/visual-qa/${project}/${name}.png`), fullPage: true });
  const axe = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa"]).analyze();
  expect(axe.violations.filter((v) => v.impact === "serious" || v.impact === "critical").map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(" | ")}`), name).toEqual([]);
};

test.describe("@journey @retail @retailfamily customer basket", () => {
  test("RF-01 bill offline, pay, read the QR from the screen, tap an allergen, share: nothing about the family leaves", async ({ page, browser }) => {
    const shopSent: string[] = [];
    await page.goto("/retail?fixture=retail");
    await expect(page.getByPlaceholder("Scan or type barcode")).toBeVisible();
    await counterAdd(page, BOOST);
    await page.waitForTimeout(1000); // sample records are loaded once
    page.on("request", (r) => /^https?:.*\/api\//.test(r.url()) && shopSent.push(r.url()));
    await page.context().setOffline(true);
    for (const c of [DAIRY, DAIRY, FROOTI]) await counterAdd(page, c);
    await page.getByRole("button", { name: "Loose items" }).click();
    await page.getByRole("button", { name: /Groundnut oil/ }).click();
    await page.getByRole("button", { name: "500 ml" }).click();
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await page.getByRole("button", { name: "Paid cash" }).click();
    const url = await readQr(page);
    expect(new URL(url).pathname + new URL(url).hash).toBe(`/basket#1.4.${BOOST}.${DAIRY}-2.${FROOTI}.lGroundnut%20oil-500ml`);
    expect(shopSent).toEqual([]);

    // Another phone.
    const ctx = await browser.newContext({ viewport: page.viewportSize()!, serviceWorkers: "block" });
    const c = await ctx.newPage();
    const errors = watchErrors(c);
    const all: string[] = [];
    c.on("request", (r) => all.push(`${r.url()} ${r.postData() ?? ""}`));
    const bodies = await stubBatch(c);
    await c.goto(url);
    await expect(c.getByRole("heading", { name: "All items (4)" })).toBeVisible();
    await expect(c.getByText("Loose item: there is no label to check.", { exact: false })).toBeVisible();
    await expect(c.getByRole("link", { name: /Photograph the label/ })).toHaveCount(1); // Frooti: no record
    await expect(fits(c, "avoid")).toHaveCount(0);
    await c.getByRole("button", { name: "Peanut" }).click();
    await expect(fits(c, "avoid")).toContainText("Groundnut oil");
    await expect(fits(c, "avoid")).not.toContainText("milk solids");
    await expect(fits(c, "unchecked")).toContainText("Not checked: 1 item(s)");
    await c.getByRole("button", { name: "Peanut" }).click();
    await c.getByRole("button", { name: "Milk" }).click();
    await expect(fits(c, "avoid")).toContainText("milk solids");
    const wa = new URL((await c.getByRole("link", { name: "Share on WhatsApp" }).getAttribute("href"))!).searchParams.get("text")!;
    expect(wa).toContain(url);
    expect(wa).not.toMatch(/avoid|milk solids|peanut/i);
    // Saved as a member: still only on this phone.
    await c.getByRole("button", { name: "Save as a family member" }).click();
    await c.getByLabel(/Full name/).fill("Zubeida");
    await c.getByRole("button", { name: "Save", exact: true }).click();
    await expect(c.getByRole("heading", { name: "For your family" })).toBeVisible();
    await expect(c.getByText("Zubeida")).toBeVisible();
    await c.reload();
    await expect(c.getByText("Zubeida")).toBeVisible();
    await expect(fits(c, "avoid")).toContainText("milk solids");
    expect(bodies.map((b) => JSON.parse(b))).toEqual(Array(bodies.length).fill({ codes: [BOOST, DAIRY, FROOTI] }));
    expect(all.join("\n")).not.toMatch(/Zubeida|peanut|allergen|Groundnut|#1\./i);
    // Leaving and coming back asks for nothing again.
    await c.getByRole("button", { name: "Save these products" }).click();
    await expect(c.getByText("Saved 2 items on this device.")).toBeVisible();
    const before = bodies.length;
    await c.getByRole("link", { name: "Open Saved" }).click();
    await expect(c).toHaveURL(/\/saved/);
    await c.goBack();
    await expect(c.getByRole("heading", { name: "All items (4)" })).toBeVisible();
    await c.waitForTimeout(500);
    expect(bodies.length).toBe(before);
    expect(errors).toEqual([]);
    await ctx.close();
  });

  test("RF-02 busy says Looking up, then fills in; a second scan in the same tab replaces the basket; a bad code says so", async ({ page }) => {
    const bodies = await stubBatch(page, (code, call) => (code === DAIRY && call === 1 ? "busy" : "found"));
    await page.goto(`/basket#1.2.${BOOST}.${DAIRY}`);
    await page.getByRole("button", { name: "Milk" }).click();
    await expect(page.getByText("Looking up 1 item(s)…")).toBeVisible();
    await expect(page.locator("[data-item=looking]")).toContainText("Looking up");
    await expect(page.getByText("No record found")).toHaveCount(0);
    await expect(fits(page, "unchecked")).toContainText("1 item(s)");
    await expect(fits(page, "avoid")).toContainText("milk solids");
    expect(JSON.parse(bodies[1])).toEqual({ codes: [DAIRY] }); // only what was missing
    await page.evaluate((h) => (location.hash = h), `1.1.${FROOTI}`);
    await expect(page.getByRole("heading", { name: "All items (1)" })).toBeVisible();
    await page.evaluate(() => (location.hash = `1.2.l${encodeURIComponent("<img src=x>")}`));
    await expect(page.getByText("This code is damaged or incomplete", { exact: false })).toBeVisible();
    await page.goto("/basket");
    await expect(page.getByText("Scan the QR on the shop’s phone", { exact: false })).toBeVisible();
  });

  test("RF-03 a private link made earlier opens the same page; what it stored still warns when the lookup is busy", async ({ page }) => {
    await stubBatch(page, () => "busy");
    await page.route(`**/api/share/${TOKEN}/basket`, (route) => route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ card, swaps: [] }) }));
    await addMember(page, "Asha", { self: true, age: "34" });
    await page.goto(`/share/${TOKEN}`);
    await expect(page.getByRole("heading", { name: "All items (3)" })).toBeVisible();
    await expect(page.getByText("Asha")).toBeVisible();
    await expect(fits(page, "unchecked")).toContainText("3 item(s)");
    await expect(fits(page, "fits")).toHaveCount(0);
  });

  test("RF-04 an expired link says so and offers nothing else", async ({ page }) => {
    await page.route(`**/api/share/${TOKEN}/basket`, (route) => route.fulfill({ status: 404, contentType: "application/json", body: JSON.stringify({ error: { code: "not_found", message: "gone" } }) }));
    await page.goto(`/share/${TOKEN}`);
    await expect(page.getByText("This link has expired or was turned off.")).toBeVisible();
    await expect(page.getByRole("link", { name: "Share on WhatsApp" })).toHaveCount(0);
  });

  test("RF-05 the densest QR we show can still be read from the screen", async ({ page }) => {
    await page.goto("/retail?fixture=retail");
    for (let i = 0; i < 26; i++) {
      await page.getByRole("button", { name: "Loose items" }).click();
      await page.getByRole("dialog").getByRole("button", { name: /Sona Masoori/ }).click();
      await page.getByRole("dialog").getByRole("button", { name: "250 g" }).click();
      await expect(page.getByRole("dialog")).toHaveCount(0);
    }
    await page.getByRole("button", { name: "Show QR" }).click();
    expect(await readQr(page)).toContain("#1.26.l");
  });
});

test("@visual @retailfamily basket page: first visit, result, saving", async ({ page }, info) => {
  await stubBatch(page);
  await page.goto(`/basket#1.5.${BOOST}.${DAIRY}-2.${FROOTI}.lGroundnut%20oil-500ml.lSona%20Masoori%20rice-250g`);
  await expect(page.locator("[data-item=found]")).toHaveCount(2);
  await audit(page, "basket-first", info.project.name);
  await page.getByRole("button", { name: "Peanut" }).click();
  await page.getByRole("button", { name: "Milk" }).click();
  await page.getByRole("button", { name: "Save as a family member" }).click();
  await audit(page, "basket-result", info.project.name);
});
