// @entry Phase 2 — product discovery and exact identification, end to end (live mode; the API answers come from the
// real discovery pipeline run over recorded provider responses, see discoveryStubs.ts).
import { expect, test } from "@playwright/test";
import { appState, BOOST, catalogueRows, offFrom, row, stubCatalogueSearch, stubDiscovery, stubExternal } from "./discoveryStubs";
import { typeBarcode } from "./stubs";

const open = (page: import("@playwright/test").Page) => page.goto("/barcode");

test("@entry DS-01 barcode → exact product → Quick View, with 'not my product' available and an identity handoff", async ({ page }) => {
  await stubDiscovery(page, [catalogueRows([]), offFrom()]);
  await open(page);
  await typeBarcode(page, BOOST);
  await expect(page).toHaveURL(/\/product/);
  await expect(page.getByRole("link", { name: "This isn’t my product" })).toBeVisible();
  const s = await appState(page);
  expect(s.identity).toMatchObject({ verdict: "exact", confirmedBy: "auto", scannedBarcode: BOOST, candidate: { source: "open_food_facts", sourceId: BOOST } });
});

test("@entry DS-02 primary source empty, another source down → the match from the working source still opens", async ({ page }) => {
  const down: ReturnType<typeof catalogueRows> = { id: "rahasya_catalogue", priority: 0, accepts: "gtin", lookup: async () => ({ kind: "unavailable" }) };
  await stubDiscovery(page, [down, offFrom()]);
  await open(page);
  await typeBarcode(page, BOOST);
  await expect(page).toHaveURL(/\/product/);
});

test("@entry DS-03 a record for another market is NOT presented as the product: confirm, or say it isn't mine", async ({ page }) => {
  await stubDiscovery(page, [offFrom((b) => (b.product.countries_tags = ["en:france"]))]);
  await open(page);
  await typeBarcode(page, BOOST);
  await expect(page.getByRole("heading", { name: "This record is for another market" })).toBeVisible();
  await expect(page.getByText("Community-contributed record")).toBeVisible();
  await expect(page.getByText(/verified/i).first()).toBeVisible(); // only as "nutrition is not verified"
  await page.getByRole("button", { name: "This isn’t my product" }).click();
  await expect(page.getByText(`Barcode ${BOOST} stays saved`)).toBeVisible();
  await page.getByRole("button", { name: "Other ways" }).click();
  await page.getByRole("button", { name: /Look at the matches again/ }).click();
  await expect(page.getByRole("heading", { name: "This record is for another market" })).toBeVisible();
  await page.getByRole("button", { name: "Yes, this is my product" }).click();
  await expect(page).toHaveURL(/\/product/);
  const s = await appState(page);
  expect(s.identity).toMatchObject({ verdict: "different_market", confirmedBy: "user" });
  expect(s.scan.match.status).toBe("LIKELY_MATCH");
});

test("@entry DS-04 two sources disagree → the user chooses; the choice is saved as the user's", async ({ page }) => {
  await stubDiscovery(page, [catalogueRows([row()]), offFrom()]);
  await open(page);
  await typeBarcode(page, BOOST);
  await expect(page.getByRole("heading", { name: "More than one product could match" })).toBeVisible();
  await expect(page.getByText("The sources name different brands.")).toBeVisible();
  const cards = page.getByRole("button", { name: "Yes, this is my product" });
  await expect(cards).toHaveCount(2);
  await cards.nth(1).click(); // the community record
  await expect(page).toHaveURL(/\/product/);
  const s = await appState(page);
  expect(s.identity).toMatchObject({ confirmedBy: "user", candidate: { source: "open_food_facts" } });
});

test("@entry DS-05 identified but nutrition unreadable → still the product; continue to the nutrition label", async ({ page }) => {
  await stubDiscovery(page, [offFrom((b) => (b.product.schema_version = 999))]);
  await open(page);
  await typeBarcode(page, BOOST);
  await expect(page.getByRole("heading", { name: "We found your product, but not its nutrition" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Snap the back label" })).toBeVisible();
  expect((await appState(page)).capture).toMatchObject({ code: BOOST, kind: "known", known: { handoff: { nutrition: "unreadable", candidate: { sourceId: BOOST } } } });
});

test("@entry DS-06 no source has it → recovery → name it yourself → label photo, identity kept as the user's note", async ({ page }) => {
  await stubDiscovery(page, [catalogueRows([]), offFrom(undefined, 404)]);
  await open(page);
  await typeBarcode(page, BOOST);
  await expect(page.getByRole("heading", { name: /first to scan this/i })).toBeVisible();
  await page.getByRole("button", { name: "Other ways" }).click();
  await page.getByRole("button", { name: /Name the product yourself/ }).click();
  await page.getByLabel("Product name").fill("Horlicks Boost");
  await page.getByLabel("Pack size (optional)").fill("500 g");
  await page.getByRole("button", { name: "Continue to the nutrition label" }).click();
  await expect(page).toHaveURL(new RegExp(`/scan\\?barcode=${BOOST}`));
  const s = await appState(page);
  expect(s.identity).toMatchObject({ confirmedBy: "manual", candidate: null, manual: { name: "Horlicks Boost", packText: "500 g" }, scannedBarcode: BOOST });
  expect(s.recovery).toMatchObject({ barcode: BOOST, reason: "no_match" });
});

test("@entry DS-07 no source has it → continue straight to the label photo without any product record", async ({ page }) => {
  await stubDiscovery(page, [catalogueRows([]), offFrom(undefined, 404)]);
  await open(page);
  await typeBarcode(page, BOOST);
  await expect(page.getByRole("button", { name: "Snap the back label" })).toBeVisible();
  const s = await appState(page);
  expect(s.identity).toBeNull();
  expect(s.capture).toMatchObject({ code: BOOST, kind: "first", known: null });
  expect(s.recovery).toMatchObject({ barcode: BOOST });
});

test("@entry DS-08 a database that did not answer is never 'not found'", async ({ page }) => {
  await stubDiscovery(page, [catalogueRows([]), offFrom(undefined, 503)]);
  await open(page);
  await typeBarcode(page, BOOST);
  await expect(page.getByText(/couldn.t reach|temporarily unavailable|didn.t answer/i).first()).toBeVisible();
  await expect(page.getByText(/first to scan/i)).toHaveCount(0);
});

test("@entry DS-09 search: a typed barcode goes to the barcode lookup, not a name search", async ({ page }) => {
  let nameSearches = 0;
  await stubCatalogueSearch(page, () => (nameSearches++, { products: [], hasMore: false }));
  await stubDiscovery(page, [catalogueRows([]), offFrom()]);
  await page.goto("/search");
  await page.getByRole("searchbox").fill(BOOST);
  await page.getByRole("button", { name: "Look up this barcode" }).click();
  await expect(page).toHaveURL(/\/product/);
  expect(nameSearches).toBe(0);
});

test("@entry DS-10 search: nothing in the catalogue → search more sources → pick → barcode lookup", async ({ page }) => {
  await stubCatalogueSearch(page, () => ({ products: [], hasMore: false }));
  const cands = await stubExternal(page);
  await stubDiscovery(page, [catalogueRows([]), offFrom()]);
  await page.goto("/search");
  await page.getByRole("searchbox").fill("parle g");
  await page.getByRole("button", { name: "Search more sources" }).click();
  await expect(page.getByText(cands[0].name).first()).toBeVisible();
  await expect(page.getByText("Community-contributed record").first()).toBeVisible();
  await page.getByRole("button", { name: "Look up this product’s barcode" }).first().click();
  await expect(page).toHaveURL(/\/barcode\?code=/);
  // The stubbed OFF answers with the Boost record for ANY code: a record carrying a different code than the one asked
  // for must be refused (code mismatch), so the user lands in recovery, not on the wrong product.
  await expect(page.getByRole("button", { name: "Snap the back label" })).toBeVisible();
  await expect(page).not.toHaveURL(/\/product/);
});

test("@entry DS-11 search: the wider search failing does not hide the catalogue and says so", async ({ page }) => {
  await stubCatalogueSearch(page, () => ({ products: [], hasMore: false }));
  await stubExternal(page, "503");
  await page.goto("/search");
  await page.getByRole("searchbox").fill("parle g");
  await page.getByRole("button", { name: "Search more sources" }).click();
  await expect(page.getByText(/wider search didn.t answer/i)).toBeVisible();
  await expect(page.getByText(/Nothing found there either/)).toHaveCount(0);
});

test("@entry DS-12 search: nothing found → name the product yourself → label photo (query kept)", async ({ page }) => {
  await stubCatalogueSearch(page, () => ({ products: [], hasMore: false }));
  await page.goto("/search");
  await page.getByRole("searchbox").fill("rare millet bar");
  await page.getByRole("button", { name: /Name the product yourself/ }).click();
  await expect(page.getByLabel("Product name")).toHaveValue("rare millet bar");
  await page.getByRole("button", { name: "Continue to the nutrition label" }).click();
  await expect(page).toHaveURL(/\/scan/);
  const s = await appState(page);
  expect(s.identity).toMatchObject({ confirmedBy: "manual", scannedBarcode: null });
  expect(s.recovery).toMatchObject({ query: "rare millet bar" });
});

test("@entry DS-13 search: the wider search is one request per press, never per keystroke", async ({ page }) => {
  await stubCatalogueSearch(page, () => ({ products: [], hasMore: false }));
  let ext = 0;
  await page.route("**/api/products/search/external**", (r) => (ext++, r.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ status: "ok", candidates: [] }) })));
  await page.goto("/search");
  await page.getByRole("searchbox").pressSequentially("parle g biscuit", { delay: 30 });
  await expect(page.getByRole("button", { name: "Search more sources" })).toBeVisible();
  expect(ext).toBe(0);
  await page.getByRole("button", { name: "Search more sources" }).click();
  await expect(page.getByText(/Nothing found there either/)).toBeVisible();
  expect(ext).toBe(1);
});
