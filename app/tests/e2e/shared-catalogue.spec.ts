// @catalogue — Phase A: user A confirms a label photo and (automatic sharing on, with a notice) →
// user B scans/searches the same barcode → B sees "Shared by one RAHASYA user · not checked".
// Route fakes stand in for the server, but what A sends is checked with the REAL validator, and B's lookup runs the REAL
// discovery pipeline with the REAL community adapter over exactly what A shared (plus recorded Open Food Facts data).
import { test, expect, type Page } from "@playwright/test";
import { rec } from "../../src/nutrition/testkit";
import { validateContribution } from "../../src/catalogue/contribution";
import { createCommunityAdapter, type ContributionRow } from "../../src/products/sources/community";
import { BOOST, offFrom, stubDiscovery } from "./discoveryStubs";
import { watchErrors } from "./helpers";

const SCAN_ID = "5c3a0000-0000-4000-8000-0000000000a1";
const label = (id: "energy" | "total_sugars" | "protein" | "carbohydrate" | "total_fat", v: string) =>
  rec({ id: `n-${id}`, nutrientId: id, declaredValue: v, declaredUnit: id === "energy" ? "kcal" : "g", basis: "per_100g", servingQty: null, servingUnit: null, extractionState: "awaiting_confirmation", evidenceStatus: "extracted_from_package_photo", productId: SCAN_ID } as never);
const SCAN = {
  scanId: SCAN_ID,
  product: { name: "Boost", brand: "Boost", variant: null, netQty: "500", netUnit: "g", servingQty: null, servingUnit: null, piecesPerServing: null, fssaiLicence: "10012345000123", barcode: BOOST, dataSource: "package_photo" },
  nutrients: [label("energy", "377"), label("total_sugars", "31"), label("protein", "7.5"), label("carbohydrate", "85.5"), label("total_fat", "0.6")] // complete enough for every check to run,
};

async function signedIn(page: Page) {
  await page.addInitScript(() => {
    const real = Storage.prototype.getItem;
    Storage.prototype.getItem = function (key: string) {
      if (/^sb-.*-auth-token$/.test(key)) return JSON.stringify({ access_token: "e2e", refresh_token: "e2e", token_type: "bearer", expires_in: 3600, expires_at: Math.floor(Date.now() / 1000) + 3600, user: { id: "u", aud: "authenticated" } });
      return real.call(this, key);
    };
  });
}

test("@catalogue A confirms label values, shared under the notice → B finds them labelled 'Shared by one RAHASYA user · not checked'", async ({ browser }) => {
  const shared: ContributionRow[] = [];
  const sentBodies: unknown[] = [];

  // ---- user A ----
  const a = await (await browser.newContext()).newPage();
  const aErrors = watchErrors(a);
  await signedIn(a);
  await a.route(`**/api/scans/${SCAN_ID}/confirm`, (r) => r.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ ...SCAN, nutrients: SCAN.nutrients.map((n) => ({ ...n, extractionState: "user_confirmed", evidenceStatus: "user_confirmed_against_package" })) }) }));
  await a.route("**/api/catalogue/contribute", async (r) => {
    const body = r.request().postDataJSON();
    sentBodies.push(body);
    const v = validateContribution(body); // the server's own rules
    if (!v.ok) return r.fulfill({ status: 400, contentType: "application/json", body: JSON.stringify({ error: { code: `bad_${v.reason}` } }) });
    const k = v.row.key;
    shared.push({ id: "c0000000-0000-4000-8000-000000000001", barcode: k.barcode, pack_qty: k.packQty, pack_unit: k.packUnit, variant_key: k.variantKey, market: k.market, preparation: k.preparation, name: v.row.name, brand: v.row.brand, variant: v.row.variant, category_tags: v.row.categoryTags, nutrients: v.row.nutrients, status: "unconfirmed", created_at: "2026-12-09T10:00:00.000Z" });
    return r.fulfill({ status: 201, contentType: "application/json", body: JSON.stringify({ id: "c1", published: false }) });
  });
  await a.goto("/about");
  await a.evaluate((s) => sessionStorage.setItem("rahasya.state.v1", JSON.stringify({ mode: { kind: "live" }, scan: s })), SCAN);
  await a.goto("/scan?review=1");

  await expect(a.getByText(/shared with other RAHASYA users, without your name or photo/)).toBeVisible();
  await expect(a.getByRole("checkbox")).toHaveCount(0); // the old opt-in is gone: nothing can be shared twice
  await a.getByRole("button", { name: "Confirm Nutrition Details" }).click();
  await expect(a.getByText("Thank you. Your confirmed values are shared", { exact: false })).toBeVisible();
  expect(sentBodies).toHaveLength(1);
  // Only product facts travel: identity, names, confirmed per-100 values. Nothing about a person or family.
  expect(Object.keys(sentBodies[0] as object).sort()).toEqual(["barcode", "brand", "categoryTags", "market", "method", "name", "nutrients", "pack", "preparation", "variant"]);
  expect(JSON.stringify(sentBodies[0])).not.toMatch(/member|profile|family|household|user|phone/i);
  expect(sentBodies[0]).toMatchObject({ market: "INDIA", pack: "500 g", method: "label_photo" });
  expect(aErrors).toEqual([]);

  // ---- user B (another browser) ----
  const b = await (await browser.newContext()).newPage();
  const bErrors = watchErrors(b);
  const community = createCommunityAdapter(() => ({
    from: (table: "catalogue_versions" | "contributions") => ({ select: () => ({ eq: async (_c: string, gtin: string) => ({ data: table === "contributions" ? shared.filter((s) => s.barcode === gtin) : [], error: null }) }) }),
  }));
  await stubDiscovery(b, [community, { ...offFrom(), stage: 2 }]);
  await b.goto("/search");
  await b.getByRole("searchbox").fill(BOOST);
  await b.keyboard.press("Enter");
  // The recorded OFF record lists another pack size, so B is asked to choose (never guessed): B picks the shared one.
  const choice = b.getByRole("listitem").filter({ hasText: "Shared by RAHASYA users" });
  await expect(choice).toContainText("Pack 500 g");
  await choice.getByRole("button", { name: "Yes, this is my product" }).click();
  await expect(b.getByText("Shared by one RAHASYA user · not checked").first()).toBeVisible({ timeout: 15_000 });
  await expect(b.locator("body")).not.toContainText("double-checked from the packet"); // never presented as the curated catalogue
  expect(bErrors).toEqual([]);
});
