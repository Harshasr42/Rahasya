// @resolver — Phase 3: every scan ends in a breakdown or one clear next step. No live AI, search or sign-in: the routes are
// faked, but the answers are built by the real resolver, merge and estimate code. Widths 360, 412 and 1366 px run in every
// project, with an axe scan and a screenshot of each screen (testdata/resolver).
import path from "node:path";
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { commonFood, estimateFromFood } from "../../src/lib/nutrition-resolver/layers/layer5-estimate";
import type { LayerResult } from "../../src/lib/nutrition-resolver/merger";
import { mergeLayers, toPayload } from "../../src/lib/nutrition-resolver/merger";
import { productView } from "../../src/lib/nutrition-resolver/view";
import { rec } from "../../src/nutrition/testkit";
import type { NutrientId, NutrientRecord } from "../../src/types/nutrition";
import { appState, BOOST, catalogueRows, offFrom, stubDiscovery } from "./discoveryStubs";
import { addMember, addToLog, expectNoOverflow, makePhoto, productName, watchErrors } from "./helpers";
import { stubBarcode, typeBarcode } from "./stubs";

const NEW = "8902579000738";
const SCAN_ID = "5c3a0000-0000-4000-8000-0000000000b2";
const json = (body: unknown, status = 200) => ({ status, contentType: "application/json", body: JSON.stringify(body) });
const noise = (e: string) => !/Failed to load resource|ERR_INTERNET_DISCONNECTED|turnstile/i.test(e);

const SESSION = { access_token: "e2e", refresh_token: "e2e", token_type: "bearer", expires_in: 3600, user: { id: "u", aud: "authenticated" } };
/** The human check always passes. `signedIn`: a session already exists. */
async function person(page: Page, signedIn: boolean) {
  await page.addInitScript(
    ({ session, on }) => {
      let give = () => {};
      Object.assign(window, { turnstile: { render: (_: unknown, o: { callback: (t: string) => void }) => (setTimeout((give = () => o.callback("tok")), 50), "w"), reset: () => setTimeout(give, 50), remove: () => {} } });
      if (!on) return;
      const real = Storage.prototype.getItem;
      Storage.prototype.getItem = function (key: string) {
        return /^sb-.*-auth-token$/.test(key) ? JSON.stringify({ ...session, expires_at: Math.floor(Date.now() / 1000) + 3600 }) : real.call(this, key);
      };
    },
    { session: SESSION, on: signedIn },
  );
  await page.route("**/auth/v1/signup**", (r) => r.fulfill(json(SESSION)));
}

const row = (nutrientId: NutrientId, declaredValue: string, over: Partial<NutrientRecord> = {}) =>
  rec({ id: `n-${nutrientId}`, nutrientId, declaredValue, declaredUnit: nutrientId === "energy" ? "kcal" : nutrientId === "sodium" ? "mg" : "g", basis: "per_100g", servingQty: null, servingUnit: null, extractionState: "awaiting_confirmation", evidenceStatus: "live_decoded", productId: SCAN_ID, variantId: SCAN_ID, ...over });
const LABEL = {
  status: "ok", accepted: true, scanId: SCAN_ID,
  product: { name: "Millet Puffs", brand: "Test Brand", variant: null, netQty: "60", netUnit: "g", servingQty: null, servingUnit: null, piecesPerServing: null, fssaiLicence: null },
  nutrients: [row("energy", "480"), row("protein", "8"), row("carbohydrate", "60"), row("total_sugars", "3"), row("total_fat", "23"), row("saturated_fat", "9"), row("sodium", "650")],
};
/** Answers /api/extract; returns the form fields each call sent (never the photo bytes). */
async function stubExtract(page: Page, body: unknown = LABEL) {
  const sent: string[] = [];
  await page.route("**/api/extract", (r) => (sent.push(r.request().postDataBuffer()!.toString("latin1").replace(/Content-Type: image[\s\S]*?\r\n--/g, "\r\n--")), r.fulfill(json(body))));
  return sent;
}
const field = (form: string, name: string) => new RegExp(`name="${name}"\\r\\n\\r\\n([^\\r]*)`).exec(form)?.[1] ?? null;

const answer = (l: LayerResult, more: object = {}) => {
  const m = mergeLayers([l]);
  return { status: "estimate", view: productView(m), payload: toPayload(m, null), ...more };
};
const bigPack: LayerResult = {
  layer: 1, origin: "other_pack", product: {}, fromPack: "120 g", ingredients: "Wheat flour, sugar, milk solids",
  nutrients: (["energy", "protein", "total_sugars"] as const).map((id, i) => row(id, ["470", "7", "24"][i], { source: "other_pack", evidenceStatus: "other_pack", extractionState: "external_record" })),
};

async function snap(page: Page, button: string | RegExp) {
  const photo = await makePhoto(page);
  const [chooser] = await Promise.all([page.waitForEvent("filechooser"), page.getByRole("button", { name: button }).click()]);
  await chooser.setFiles(photo);
}
async function scan(page: Page, code = NEW) {
  await page.goto("/barcode");
  await typeBarcode(page, code);
}
/** Each width: no sideways scroll, no serious axe finding, one screenshot. */
async function look(page: Page, name: string) {
  const before = page.viewportSize()!;
  for (const width of [360, 412, 1366]) {
    await page.setViewportSize({ width, height: width > 1000 ? 800 : 860 });
    await page.waitForTimeout(400);
    await expectNoOverflow(page);
    const bad = (await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa"]).analyze()).violations.filter((v) => v.impact === "serious" || v.impact === "critical");
    expect(bad.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).slice(0, 3).join(" | ")}`), `axe on ${name} at ${width}`).toEqual([]);
    await page.screenshot({ path: path.join("..", "testdata", "resolver", `${name}-${width}.png`), fullPage: true });
  }
  await page.setViewportSize(before);
}

test.describe("@resolver", () => {
  test("known barcode → the product at once, its source named, unknown values never 0", async ({ page }) => {
    const errors = watchErrors(page);
    await stubBarcode(page);
    await scan(page, BOOST);
    await expect(page).toHaveURL(/\/product$/);
    await expect(page.getByText(/^Open Food Facts · fetched/).first()).toBeVisible();
    await expect(page.locator("body")).not.toContainText("Read from your label");
    for (const li of await page.locator("li[data-unknown]").all()) await expect(li).toContainText("Not known");
    await look(page, "known");
    expect(errors.filter(noise)).toEqual([]);
  });

  test("unknown barcode → back-label photo → the result, shared under the notice, never 'confirmed by you'", async ({ page }) => {
    const errors = watchErrors(page);
    await person(page, true);
    await stubBarcode(page, "404");
    const sent = await stubExtract(page);
    await scan(page);
    await expect(page.getByRole("heading", { name: "You’re the first to scan this! Flip to the back label and I’ll decode it live." })).toBeVisible();
    await expect(page.getByText(/shared with other RAHASYA users, without your name/)).toBeVisible(); // before anything is sent
    await expect(page.getByRole("button", { name: "Snap the back label" })).toBeInViewport({ ratio: 1 });
    await expect.poll(() => page.evaluate(() => document.querySelector("[data-capture]")!.getBoundingClientRect().top)).toBeLessThan(200); // the next step is on screen, clear of the tab bar
    await look(page, "first");
    await snap(page, "Snap the back label");
    await expect(page).toHaveURL(/\/product$/);
    await expect(productName(page)).toHaveText(/Millet Puffs/);
    await expect(page.getByText("Read from your label", { exact: true })).toBeVisible();
    await expect(page.locator("body")).not.toContainText(/(?<!not )confirmed by you/);
    await expect(page.getByText(/not confirmed by you yet/).first()).toBeVisible();
    await expect(page.locator('[data-nutrient="energy"]')).toContainText("480");
    expect([field(sent[0], "barcode"), field(sent[0], "share"), sent.length]).toEqual([NEW, "1", 1]);
    await expect(page.locator("[data-trust-line]")).toContainText(/checks passed, 0 to check/);
    await expect(page.getByText(/Printed serving size/)).toHaveCount(0); // this label prints none
    await look(page, "decoded");
    await page.getByRole("link", { name: "Spotted a typo? Retake label" }).click();
    await expect(page).toHaveURL(new RegExp(`/scan\\?barcode=${NEW}`));
    await expect(page.getByRole("button", { name: /Upload from Gallery/ })).toBeVisible(); // not pulled back into the review
    expect(errors.filter(noise)).toEqual([]);
  });

  test("a doubtful label still goes to the review; a corrected 'per' asks the user to check", async ({ page }) => {
    await person(page, true);
    await stubBarcode(page, "404");
    await stubExtract(page, { ...LABEL, accepted: false, basisFixed: true, nutrients: LABEL.nutrients.map((n) => ({ ...n, evidenceStatus: "extracted_from_package_photo" })) });
    await scan(page);
    await snap(page, "Snap the back label");
    await expect(page.getByRole("button", { name: "Confirm Nutrition Details" })).toBeVisible();
    await expect(page.getByText("Please check the “per” on these values")).toBeVisible();
    await expect(page.getByRole("checkbox")).toHaveCount(0);
  });

  test("sharing switched off in Privacy → nothing is marked for sharing, also after 'Delete all my data'", async ({ page }) => {
    await person(page, true);
    await page.route("**/api/privacy", (r) => r.fulfill(json({ failed: [] })));
    await stubBarcode(page, "404");
    const sent = await stubExtract(page);
    await page.goto("/more/privacy");
    const toggle = page.getByRole("switch", { name: "Share label values" });
    await expect(toggle).toHaveAttribute("aria-checked", "true");
    await toggle.click();
    await expect(toggle).toHaveAttribute("aria-checked", "false");
    await look(page, "privacy");
    await page.getByRole("button", { name: "Delete all my data" }).click();
    await page.getByRole("button", { name: "Delete everything" }).click();
    await expect(page.getByText("Your data was deleted")).toBeVisible();
    await page.reload();
    await expect(toggle).toHaveAttribute("aria-checked", "false");
    await scan(page);
    await expect(page.getByText(/shared with other RAHASYA users/)).toHaveCount(0);
    await snap(page, "Snap the back label");
    await expect(page).toHaveURL(/\/product$/);
    expect(field(sent[0], "share")).toBeNull();
  });

  test("small pack → front photo → the bigger pack, named; its milk still says Avoid", async ({ page }) => {
    await person(page, true);
    await stubBarcode(page, "404");
    const m = mergeLayers([bigPack]);
    await page.route("**/api/products/estimate", (r) => r.fulfill(json({ status: "ok", next: "optional_label", retry: false, web: "not_needed", missing: ["sodium_mg", "fat_g"], view: productView(m), payload: toPayload(m, NEW), first: false, discovery: null, front: { brand: "Test Brand", name: "Cream Biscuit", flavour: null } })));
    await addMember(page, "Ravi", { self: true, allergen: "Milk" });
    await scan(page);
    await snap(page, /No table on this small pack\?/);
    await expect(page).toHaveURL(/\/product$/);
    await expect(productName(page)).toHaveText(/Cream Biscuit/);
    await expect(page.getByText("Estimated", { exact: true })).toBeVisible();
    await expect(page.getByText("From the 120 g pack", { exact: true })).toBeVisible();
    await expect(page.locator('[data-fit="avoid"]')).toContainText("milk");
    await expect(page.locator('li[data-nutrient="sodium"]')).toContainText("Not known");
    await expect(page.getByRole("button", { name: "These values match my packet" })).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Report a label problem" })).toHaveCount(0);
    await look(page, "small-pack");
  });

  test("small pack with no bigger one → keeps its name and asks for the ingredients, also after a reload", async ({ page }) => {
    await person(page, true);
    await stubBarcode(page, "404");
    await page.route("**/api/products/estimate", (r) => r.fulfill(json({ status: "need_ingredients", front: { brand: "Test Brand", name: "Tiny Toffee", flavour: null } })));
    await scan(page);
    await snap(page, /No table on this small pack\?/);
    const heading = page.getByRole("heading", { name: "This is Test Brand Tiny Toffee. Now snap its ingredient list." });
    await expect(heading).toBeVisible();
    await page.reload();
    await expect(heading).toBeVisible();
    await expect(page.getByRole("button", { name: "Snap the ingredients" })).toBeVisible();
  });

  test("food photo → pick the food → ≈ values, small / medium / large, no limits and no day total", async ({ page }) => {
    const errors = watchErrors(page);
    await person(page, true);
    await stubBarcode(page, "404");
    const f = commonFood("samosa")!;
    const food = { id: f.id, name: f.name, portions: f.portions };
    await page.route("**/api/products/estimate", (r) => r.fulfill(json(r.request().headers()["content-type"]?.startsWith("multipart") ? { status: "choose_food", foods: [food] } : answer(estimateFromFood(f), { food }))));
    await addMember(page, "Ravi", { self: true, sodiumMg: "1" });
    await scan(page);
    await snap(page, /Snap the ingredients or food instead/);
    await expect(page.getByRole("heading", { name: "Which food is it?" })).toBeVisible();
    await look(page, "foods");
    await page.getByRole("button", { name: f.name, exact: true }).click();
    await expect(page).toHaveURL(/\/product$/);
    await expect(page.getByText("These are estimates")).toBeVisible();
    await expect(page.getByRole("button", { name: `Medium · ${f.portions[1]} g` })).toHaveAttribute("aria-pressed", "true");
    const energy = page.locator('li[data-nutrient="energy"]');
    const medium = await energy.innerText();
    expect(medium).toContain("≈");
    await page.getByRole("button", { name: /^Large/ }).click();
    await expect.poll(() => energy.innerText()).not.toBe(medium);
    await expect(page.locator("[data-limit]")).toHaveCount(0); // a 1 mg limit exists, and is not applied
    await expect(page.getByRole("button", { name: /Compare/ })).toHaveCount(0);
    await addToLog(page, "Ravi");
    await expect(page.getByText(/Estimated amounts are not added to the day’s totals/)).toBeVisible();
    await expect(page.getByTestId("member-targets")).toHaveCount(0);
    await look(page, "estimate");
    expect(errors.filter(noise)).toEqual([]);
  });

  test("signed out → the check opens in place → signed in → photo → result; the barcode survives a reload in between", async ({ page }) => {
    await person(page, false);
    await stubDiscovery(page, [offFrom((b) => (b.product.schema_version = 999))]); // known product, unreadable nutrition
    await stubExtract(page);
    await scan(page, BOOST);
    await expect(page.getByRole("heading", { name: "We found your product, but not its nutrition" })).toBeVisible();
    await page.reload();
    await expect(page.getByRole("heading", { name: "We found your product, but not its nutrition" })).toBeVisible();
    await expect(page.getByLabel(/type the barcode/i)).toHaveValue(BOOST);
    await page.evaluate(() => {
      const w = window as unknown as { turnstile: { render: unknown }; pass?: () => void };
      w.turnstile.render = (_: unknown, o: { callback: (t: string) => void }) => ((w.pass = () => o.callback("tok")), "w"); // hold the check open
    });
    await page.getByRole("button", { name: "Snap the back label" }).click();
    await expect(page.getByRole("group", { name: "One quick check before the photo" })).toBeVisible();
    await expect(page).toHaveURL(/\/barcode\?capture=1$/);
    await look(page, "sign-in");
    await page.evaluate(() => {
      const w = window as unknown as { turnstile: { render: unknown }; pass: () => void };
      w.turnstile.render = (_: unknown, o: { callback: (t: string) => void }) => (setTimeout(() => o.callback("tok2"), 50), "w");
      w.pass();
    });
    await expect(page.getByRole("group", { name: "One quick check before the photo" })).toHaveCount(0);
    await snap(page, "Snap the back label");
    await expect(page).toHaveURL(/\/product$/);
    const s = await appState(page);
    expect(s.scan.product.barcode).toBe(BOOST);
    expect(s.identity).toMatchObject({ scannedBarcode: BOOST, candidate: { sourceId: BOOST } }); // what was known is kept
    expect(s.capture).toBeNull();
  });

  test("a source is down → says so, offers a retry AND the photo, and never claims 'first'", async ({ page }) => {
    await person(page, true);
    await stubBarcode(page, ["503", "ok"]);
    await scan(page, BOOST);
    await expect(page.locator("main:visible [role=alert]").first()).toContainText("temporarily unavailable");
    await expect(page.getByText(/first to scan/)).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Snap the back label" })).toBeVisible();
    await look(page, "source-down");
    await page.getByRole("button", { name: "Try again" }).click();
    await expect(page).toHaveURL(/\/product$/);
  });

  test("offline → plain words and a retry; offline during the photo keeps the barcode and says so", async ({ page, context }) => {
    await person(page, true);
    await stubBarcode(page, "404");
    await page.goto("/barcode");
    await context.setOffline(true);
    await typeBarcode(page, NEW);
    await expect(page.locator("main:visible [role=alert]").first()).toContainText(/offline/i);
    await context.setOffline(false);
    await page.getByRole("button", { name: "Try again" }).click();
    await expect(page.getByRole("heading", { name: /first to scan this/ })).toBeVisible();
    await context.setOffline(true);
    await snap(page, "Snap the back label");
    await expect(page.locator("[data-capture] [role=alert]")).toContainText(/offline/i);
    await expect(page.getByLabel(/type the barcode/i)).toHaveValue(NEW);
    await context.setOffline(false);
  });

  test("the paid web search is offered only when the server allows it, and never starts by itself", async ({ page }) => {
    await person(page, true);
    let paid = 0;
    await stubDiscovery(page, [catalogueRows([]), offFrom(undefined, 404)], undefined, { web: { state: async () => "available", run: async () => (paid++, { kind: "nothing" }) } });
    await scan(page, BOOST);
    await expect(page.getByRole("heading", { name: /first to scan this/ })).toBeVisible();
    await page.getByRole("button", { name: "Other ways" }).click();
    expect(paid).toBe(0);
    await page.getByRole("button", { name: /Search the web/ }).click();
    await expect(page.getByText("The web search found nothing we could use.")).toBeVisible();
    expect(paid).toBe(1);
    await page.getByRole("button", { name: "Other ways" }).click();
    await expect(page.getByRole("button", { name: /Search the web/ })).toHaveCount(0);
  });

  test("the daily photo limit has its own sentence, and typing the values is still there", async ({ page }) => {
    await person(page, true);
    await stubBarcode(page, "404");
    await page.route("**/api/extract", (r) => r.fulfill(json({ error: { code: "quota_exhausted", message: "x" } }, 429)));
    await scan(page);
    await snap(page, "Snap the back label");
    await expect(page.locator("[data-capture] [role=alert]")).toContainText("Today’s photo limit is reached");
    await page.getByRole("button", { name: "Other ways" }).click();
    await expect(page.getByRole("link", { name: /Type the values from the packet/ })).toBeVisible();
  });
});
