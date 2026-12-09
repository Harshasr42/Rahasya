// PWA (FINAL-BUILD-PLAN Phase 6): manifest, and the app shell + a saved product open with the network OFF.
import { test, expect } from "@playwright/test";
import { productName } from "./helpers";
import { stubBarcode, typeBarcode } from "./stubs";

test.use({ serviceWorkers: "allow" });

test("PWA-01 manifest is served with installable icons @pwa", async ({ request }) => {
  const m = await (await request.get("/manifest.webmanifest")).json();
  expect(m.display).toBe("standalone");
  expect(m.icons.map((i: { sizes: string }) => i.sizes)).toEqual(expect.arrayContaining(["192x192", "512x512"]));
});

test("PWA-02 offline: the Saved page and a saved product open with the network off; /api is never cached @pwa", async ({ page, context }) => {
  await stubBarcode(page); // context-level SW requests are not stubbed, so this test stays on recorded sample data
  await page.goto("/barcode?fixture=barcode");
  await typeBarcode(page, "8909106018327");
  await page.getByRole("button", { name: "Save Calculation" }).click();
  await expect(page.getByText("Calculation saved")).toBeVisible();
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
  });
  await page.reload(); // now controlled by the SW; static files of this load get cached
  await page.goto("/saved");
  await page.waitForTimeout(500);
  await context.setOffline(true);
  await page.reload();
  await expect(page.getByRole("heading", { level: 1, name: "Saved" })).toBeVisible();
  const starred = page.locator("section", { has: page.getByRole("heading", { name: "Starred" }) });
  await starred.getByRole("link", { name: /Boost/ }).click();
  await expect(productName(page)).toHaveText(/Boost/);
  await expect(page.getByText(/Saved copy from/)).toBeVisible();
  const keys = await page.evaluate(async () => {
    const out: string[] = [];
    for (const k of await caches.keys()) for (const r of await (await caches.open(k)).keys()) out.push(new URL(r.url).pathname);
    return out;
  });
  expect(keys.filter((k) => k.startsWith("/api/"))).toEqual([]);
  await context.setOffline(false);
});
