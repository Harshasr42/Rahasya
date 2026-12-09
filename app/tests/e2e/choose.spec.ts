// @choose — source comparison states, candidate confirmation, comparisons that must not happen, and save → view →
// remove. Every API is stubbed: the real database (migration 0005) is NOT exercised here.
import { test, expect, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { expectNoOverflow, watchErrors } from "./helpers";
import { rec } from "../../src/nutrition/testkit";
import type { Side, Snapshot } from "../../src/saved/snapshot";
import type { TrustReport } from "../../src/trust/types";

const n = (id: "total_sugars" | "sodium" | "protein", v: string) => rec({ nutrientId: id, declaredValue: v, declaredUnit: id === "sodium" ? "mg" : "g", basis: "per_100g", source: "open_food_facts", extractionState: "external_record", evidenceStatus: "external_community" });
const side = (ref: string, name: string, sugar: string, categories = ["en:biscuits"]): Side => ({
  ref, name, brand: "Testco", variant: null, barcode: ref, source: "open_food_facts", confirmed: false,
  retrievedAt: "2026-12-01T00:00:00.000Z", lastModified: null, categories, allergens: null, ingredients: null,
  nutrients: [n("total_sugars", sugar), n("sodium", "200")],
});
const SNAPSHOT: Snapshot = { v: 1, sample: false, goal: "total_sugars", portion: { value: "30", unit: "g" }, original: side("8901063139374", "Cream Biscuit", "40"), alternative: { ...side("8901491101837", "Plain Biscuit", "10"), source: "open_food_facts" } };
const scan = {
  scanId: "off:8901063139374",
  product: { name: "Cream Biscuit", brand: "Testco", variant: null, netQty: null, netUnit: null, servingQty: null, servingUnit: null, piecesPerServing: null, fssaiLicence: null, barcode: "8901063139374", dataSource: "open_food_facts", categoryTags: ["en:biscuits"] },
  nutrients: SNAPSHOT.original.nutrients,
};

/** A signed-in browser without any network: whatever key the Supabase client reads gets this session. */
async function signedIn(page: Page) {
  await page.addInitScript(() => {
    const real = Storage.prototype.getItem;
    Storage.prototype.getItem = function (key: string) {
      if (/^sb-.*-auth-token$/.test(key)) return JSON.stringify({ access_token: "e2e", refresh_token: "e2e", token_type: "bearer", expires_in: 3600, expires_at: Math.floor(Date.now() / 1000) + 3600, user: { id: "u", aud: "authenticated" } });
      return real.call(this, key);
    };
  });
}
async function seed(page: Page, state: object) {
  await page.goto("/about");
  await page.evaluate((s) => sessionStorage.setItem("rahasya.state.v1", JSON.stringify(s)), { mode: { kind: "live" }, ...state });
}
const json = (body: unknown, status = 200) => ({ status, contentType: "application/json", body: JSON.stringify(body) });

const report = (over: Partial<TrustReport>): TrustReport => ({
  identity: { state: "needs_confirmation", reasons: [] },
  sources: [
    { id: "rahasya_catalogue", status: "no_match" },
    { id: "open_food_facts", status: "unavailable" },
    { id: "off_search", status: "matched" },
    { id: "store_master", status: "not_configured" },
  ],
  official: "none_supported",
  used: [],
  fields: [],
  offers: [],
  notUsed: [],
  insufficientData: false,
  checkedAt: "2026-12-09T00:00:00.000Z",
  ...over,
});
const OFFER = { candidate: { source: "off_search" as const, sourceId: "8901063139381", sourceUrl: null, retrievedAt: null, barcode: "8901063139381", brand: "Testco", name: "Cream Biscuit", variant: null, packQty: null, packUnit: null, packCount: null, packText: "60 g", manufacturer: null, market: "UNKNOWN" as const, countriesTags: [], categoryTags: [], imageUrl: null, isSample: false, evidence: "community" as const }, reasons: ["name_only"] };

test("@choose sources: nothing is asked until opened; failure, retry, confirm a candidate, insufficient data", async ({ page }) => {
  const bodies: { confirmed: unknown }[] = [];
  await page.route("**/api/products/verify", async (r) => {
    bodies.push(r.request().postDataJSON() as { confirmed: unknown });
    if (bodies.length === 1) return r.fulfill(json({ error: { code: "server_error" } }, 500));
    if (bodies.length === 2) return r.fulfill(json(report({ offers: [OFFER] })));
    return r.fulfill(json(report({ identity: { state: "user_confirmed", reasons: [] }, insufficientData: true })));
  });
  await seed(page, { scan, comparison: { snapshot: SNAPSHOT, from: "choose" } });
  await page.goto("/compare");
  const toggle = page.getByRole("button", { name: "Compare sources" });
  await expect(toggle).toHaveAttribute("aria-expanded", "false");
  expect(bodies).toHaveLength(0);
  await toggle.click();
  await expect(page.getByText("The sources could not be checked.")).toBeVisible();
  await page.getByRole("button", { name: "Try again" }).click();
  await expect(page.getByText("Is this your product?")).toBeVisible();
  await expect(page.locator('[data-source="open_food_facts"]')).toContainText("Unavailable");
  await expect(page.getByText("None supported")).toBeVisible();
  await page.getByRole("button", { name: "Yes, this is it" }).click();
  await expect(page.getByText("Confirmed by you — not barcode verified")).toBeVisible();
  await expect(page.getByText("Insufficient data")).toBeVisible();
  expect(bodies[2].confirmed).toEqual({ source: "off_search", sourceId: "8901063139381", barcode: "8901063139381" });
  await toggle.click();
  await toggle.click();
  expect(bodies, "reopening does not ask again").toHaveLength(3);
  await expectNoOverflow(page);
});

test("@choose unrelated foods are not compared", async ({ page }) => {
  const snapshot = { ...SNAPSHOT, alternative: { ...SNAPSHOT.alternative, categories: ["en:chips"] } };
  await seed(page, { scan, comparison: { snapshot, from: "choose" } });
  await page.goto("/compare");
  await expect(page.getByText("These are different kinds of food, so their numbers are not compared.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Save Alternative" })).toHaveCount(0);
});

test("@choose compare → save → Saved → view → remove, keeping product and portion", async ({ page }) => {
  type Item = { id: string; snapshot: Snapshot; savedAt: string | null; feedback: string | null };
  let items: Item[] = [];
  await signedIn(page);
  await page.route("**/api/list", (r) => r.fulfill(json({ items: [] })));
  await page.route("**/api/saved", async (r) => {
    const method = r.request().method();
    if (method === "GET") return r.fulfill(json({ items }));
    const body = r.request().postDataJSON() as { snapshot: Snapshot; saved: boolean; feedback?: string; id?: string };
    if (method === "DELETE") items = items.filter((i) => i.id !== body.id);
    else items = [{ id: "00000000-0000-4000-8000-000000000001", snapshot: body.snapshot, savedAt: body.saved ? "2026-12-07T10:00:00.000Z" : (items[0]?.savedAt ?? null), feedback: body.feedback ?? items[0]?.feedback ?? null }];
    return r.fulfill(json({ ok: true }));
  });
  const errors = watchErrors(page);
  await seed(page, { scan, comparison: { snapshot: SNAPSHOT, from: "choose" }, checkingFor: "m1" });
  await page.goto("/compare");
  await expect(page.getByText("9.0 g less total sugars per 30 g")).toBeVisible();
  await expect(page.locator('[data-nutrient="protein"]')).toHaveCount(1);
  await expect(page.locator('[data-nutrient="protein"]')).toContainText("Unavailable");
  const axe = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa"]).analyze();
  expect(axe.violations.map((v) => `${v.id}: ${v.nodes.map((x) => x.html.slice(0, 140)).join(" | ")}`)).toEqual([]);
  await page.getByRole("button", { name: "Save Alternative" }).click();
  await expect(page.getByRole("button", { name: "Saved to Alternatives" })).toBeVisible();
  await page.getByRole("navigation", { name: "Primary navigation" }).getByRole("link", { name: "Saved" }).click();
  await expect(page.getByText("1 saved alternative")).toBeVisible();
  await page.getByRole("radio", { name: "Lower Sodium" }).click();
  await expect(page.getByText("No matching saved alternatives")).toBeVisible();
  await page.getByRole("button", { name: "Show all saved" }).click();
  await page.getByRole("button", { name: "View comparison" }).click();
  await expect(page.getByRole("link", { name: "Back to Saved" }).first()).toBeVisible();
  await expect(page.getByRole("heading", { name: "Plain Biscuit" }).or(page.getByRole("heading", { name: /Testco Plain Biscuit/ }))).toBeVisible();
  const kept = await page.evaluate(() => JSON.parse(sessionStorage.getItem("rahasya.state.v1")!) as { checkingFor: string; scan: { scanId: string } });
  expect(kept).toMatchObject({ checkingFor: "m1", scan: { scanId: scan.scanId } });
  await page.getByRole("link", { name: "Back to Saved" }).first().click();
  await page.getByRole("button", { name: "Remove from saved" }).click();
  await expect(page.getByText("You haven't saved any alternatives yet.")).toBeVisible();
  expect(errors).toEqual([]);
});

test("@choose a double tap sends one save and shows no error", async ({ page }) => {
  let posts = 0;
  let saved = false;
  await signedIn(page);
  await page.route("**/api/saved", async (r) => {
    if (r.request().method() === "GET") return r.fulfill(json({ items: saved ? [{ id: "00000000-0000-4000-8000-000000000001", snapshot: SNAPSHOT, savedAt: "2026-12-07T10:00:00.000Z", feedback: null }] : [] }));
    posts++;
    await new Promise((done) => setTimeout(done, 400));
    saved = true;
    return r.fulfill(json({ ok: true }));
  });
  await seed(page, { scan, comparison: { snapshot: SNAPSHOT, from: "choose" } });
  await page.goto("/compare");
  await page.getByRole("button", { name: "Save Alternative" }).dblclick();
  await expect(page.getByRole("button", { name: "Saved to Alternatives" })).toBeVisible();
  expect(posts).toBe(1);
  await expect(page.getByText(/Nothing was changed/)).toHaveCount(0);
});

test("@choose Choose Better and Product Comparison keep the Scan tab current", async ({ page }) => {
  await seed(page, { scan, comparison: { snapshot: SNAPSHOT, from: "choose" } });
  await page.route("**/api/products/compare", (r) => r.fulfill(json({ status: "none", candidates: [], coverage: [] })));
  for (const path of ["/compare", "/choose"]) {
    await page.goto(path);
    await expect(page.getByRole("navigation", { name: "Primary navigation" }).getByRole("link", { name: "Scan" })).toHaveAttribute("aria-current", "page");
  }
});

test("@choose a database without the table says nothing was saved", async ({ page }) => {
  await signedIn(page);
  await page.route("**/api/saved", (r) => r.fulfill(json({ error: { code: "not_ready" } }, 503)));
  await seed(page, { scan, comparison: { snapshot: SNAPSHOT, from: "choose" } });
  await page.goto("/compare");
  await page.getByRole("button", { name: "Save Alternative" }).click();
  await expect(page.getByText("Saving is not set up yet, so nothing was saved.")).toBeVisible();
  await expect(page.getByRole("button", { name: "Saved to Alternatives" })).toHaveCount(0);
});
