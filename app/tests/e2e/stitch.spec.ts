// @stitch — the app's screens against the approved Stitch renders (testdata/stitch-ref, made by scripts/stitch-ref.mjs).
// Deterministic capture: same Chromium, viewport, scale 1, locale, timezone, fonts loaded, motion frozen.
// Each run records the measured difference per screen and width (testdata/stitch-diff/<width>/<screen>.json) and
// fails only above the stated tolerance. The references are read, never written.
import { test, expect, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { readFileSync, mkdirSync, writeFileSync, existsSync } from "node:fs";
import { join } from "node:path";
import { STITCH_VIEWPORTS, FREEZE_CSS } from "./stitch-capture.mjs";
import { RAO_FAMILY, RAO_LABEL, RAO_RECENTS, RAO_SCAN } from "./stitchFixtures";
import { COMPARISON, SLURRP, stubPhase3 } from "./stitchPhase3";

const REF = join(__dirname, "../../../testdata/stitch-ref");
const OUT = join(__dirname, "../../../testdata/stitch-diff");
/** Share of pixels allowed to differ (font hinting between CDN Google Fonts and next/font self-hosted copies). */
const TOLERANCE = Number(process.env.STITCH_TOLERANCE ?? 0.02);

test.use({ deviceScaleFactor: 1, locale: "en-IN", timezoneId: "Asia/Kolkata", isMobile: false, hasTouch: false });

async function seed(page: Page, scan: object | null = RAO_SCAN(), extra: object = {}) {
  // The human check is a third-party widget: replaced by a silent stub so captures are deterministic and offline.
  await page.addInitScript(() => {
    window.turnstile = { render: () => "stub", reset: () => {}, remove: () => {} };
  });
  await page.goto("/");
  const day = await page.evaluate(() => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  });
  await page.evaluate(
    async ({ fam, recents, scan, extra }) => {
      localStorage.setItem("rahasya.recents.v1", JSON.stringify(recents));
      sessionStorage.setItem("rahasya.state.v1", JSON.stringify({ mode: { kind: "live" }, scan, ...extra }));
      localStorage.setItem("rahasya.lang", "en");
      await new Promise<void>((res, rej) => {
        const r = indexedDB.open("rahasya-family", 1);
        r.onupgradeneeded = () => r.result.createObjectStore("kv");
        r.onerror = () => rej(r.error);
        r.onsuccess = () => {
          const tx = r.result.transaction("kv", "readwrite");
          tx.objectStore("kv").put(fam, "state.v1");
          tx.oncomplete = () => (r.result.close(), res());
          tx.onerror = () => rej(tx.error);
        };
      });
    },
    { fam: RAO_FAMILY(day), recents: RAO_RECENTS(new Date()), scan, extra },
  );
}

async function capture(page: Page): Promise<Buffer> {
  await page.addStyleTag({ content: FREEZE_CSS });
  await page.evaluate(async () => {
    await document.fonts.ready;
    await Promise.all([...document.images].map((i) => (i.complete ? null : new Promise((r) => (i.onload = i.onerror = r)))));
  });
  return page.screenshot({ fullPage: true, animations: "disabled", caret: "hide" });
}

/** Pixel difference computed in the browser (no image library needed): share of pixels whose RGB differs by > 16. */
async function diff(page: Page, a: Buffer, b: Buffer) {
  return page.evaluate(
    async ([a64, b64]) => {
      const load = (s: string) => new Promise<HTMLImageElement>((res) => { const i = new Image(); i.onload = () => res(i); i.src = `data:image/png;base64,${s}`; });
      const [ia, ib] = await Promise.all([load(a64), load(b64)]);
      const w = Math.max(ia.width, ib.width), h = Math.max(ia.height, ib.height);
      const px = (img: HTMLImageElement) => { const c = document.createElement("canvas"); c.width = w; c.height = h; const x = c.getContext("2d")!; x.fillStyle = "#fff"; x.fillRect(0, 0, w, h); x.drawImage(img, 0, 0); return x.getImageData(0, 0, w, h).data; };
      const da = px(ia), db = px(ib);
      let bad = 0;
      for (let i = 0; i < da.length; i += 4) if (Math.abs(da[i] - db[i]) + Math.abs(da[i + 1] - db[i + 1]) + Math.abs(da[i + 2] - db[i + 2]) > 16) bad++;
      return { width: w, height: h, refSize: [ib.width, ib.height], appSize: [ia.width, ia.height], diffPixels: bad, share: bad / (w * h) };
    },
    [a.toString("base64"), b.toString("base64")] as const,
  );
}

/**
 * Content the app intentionally does not store, substituted in the captured page only (TRACEABILITY §Stitch):
 * the household name ("Rao Family"; the app has no household-name field and shows "<self>'s Family").
 */
const HOUSEHOLD = async (page: Page) => {
  await page.locator("header h1").first().evaluate((h) => (h.textContent = "Rao Family"));
  // Stitch words its sample focus differently from the app's structured focus names; substituted for the pixel check.
  const focus = ["Sugar balance", "Lower sodium", "Protein goal", "Added sugar"];
  await page.locator(".member-card h3 + p").evaluateAll((ps, f) => ps.forEach((p, i) => (p.textContent = f[i])), focus);
};

/** A synthetic label photo (drawn in the page: the export's own photo is behind Google sign-in). */
export async function labelPhoto(page: Page): Promise<Buffer> {
  const url = await page.evaluate(() => {
    const c = document.createElement("canvas");
    c.width = 1200;
    c.height = 1400;
    const x = c.getContext("2d")!;
    x.fillStyle = "#f5f3ea";
    x.fillRect(0, 0, c.width, c.height);
    x.fillStyle = "#111";
    x.font = "bold 56px sans-serif";
    x.fillText("Nutrition Information (per 100 g)", 80, 140);
    x.font = "48px sans-serif";
    ["Energy 386 kcal", "Protein 11.4 g", "Carbohydrate 68.5 g", "Total Sugars 14.2 g", "Added Sugars 9.0 g", "Total Fat 5.4 g", "Saturated Fat 1.2 g", "Sodium 210 mg"].forEach((l, i) => {
      x.fillText(l, 80, 280 + i * 120);
      x.fillRect(80, 310 + i * 120, 1040, 3);
    });
    return c.toDataURL("image/jpeg", 0.92);
  });
  return Buffer.from(url.split(",")[1], "base64");
}

/** The source comparison is an owner-requested addition (Phase 3) that the export does not draw. */
/** Phase 4's share / report links are not in the export either. */
const NO_PRODUCT_ACTIONS = (page: Page) => page.addStyleTag({ content: "[data-product-actions]{display:none!important}" });
const NO_SOURCE_EXPANDER = async (page: Page) => {
  await page.addStyleTag({ content: 'section[aria-label="Compare sources"]{display:none!important}' });
  await NO_PRODUCT_ACTIONS(page);
};

interface Screen {
  screen: string;
  path: string;
  scan?: object | null;
  extra?: object;
  setup?: (page: Page) => Promise<unknown>;
  prepare?: (page: Page) => Promise<unknown>;
  /** Content the app adds or cannot have (product images): the difference is recorded, not gated. */
  measureOnly?: boolean;
}

const SCREENS: Screen[] = [
  { screen: "home_dashboard", path: "/", prepare: HOUSEHOLD },
  { screen: "scan_food", path: "/scan", scan: null },
  {
    screen: "review_nutrition_label",
    path: "/scan?fixture=clear",
    scan: null,
    prepare: async (page) => {
      await page.getByLabel("Take photo").setInputFiles({ name: "label.jpg", mimeType: "image/jpeg", buffer: await labelPhoto(page) });
      await page.getByRole("button", { name: "Extract Nutrition Information" }).waitFor();
    },
  },
  { screen: "review_nutrition_details", path: "/scan", scan: RAO_LABEL(false), prepare: NO_SOURCE_EXPANDER },
  { screen: "calculate_portion", path: "/product", scan: RAO_LABEL(true), prepare: NO_PRODUCT_ACTIONS },
  { screen: "choose_better", path: "/choose", scan: SLURRP, extra: { category: "breakfast-cereals" }, setup: stubPhase3, measureOnly: true },
  { screen: "product_comparison", path: "/compare", scan: SLURRP, extra: { comparison: { snapshot: COMPARISON, from: "choose" } }, setup: stubPhase3, prepare: NO_SOURCE_EXPANDER, measureOnly: true },
  { screen: "saved_alternatives", path: "/saved", scan: null, setup: stubPhase3, measureOnly: true },
  // Phase 4: avatar images are missing from the export, and the app adds honesty lines, so these are measured.
  { screen: "family_lens", path: "/family", measureOnly: true },
  { screen: "individual_member_profile", path: "/family/member?id=ananya", measureOnly: true },
  { screen: "add_family_member", path: "/family/add", measureOnly: true },
  { screen: "add_food", path: "/log", scan: SLURRP, measureOnly: true },
  { screen: "daily_nutrition_tracking", path: "/tracking", measureOnly: true },
];

for (const { screen, path, scan, extra, setup, prepare, measureOnly } of SCREENS) {
  for (const [name, viewport] of Object.entries(STITCH_VIEWPORTS)) {
    test(`@stitch ${screen} @ ${name}`, async ({ page }, info) => {
      test.skip(info.project.name !== "m412", "widths are iterated inside one project");
      const ref = join(REF, name, `${screen}.png`);
      test.skip(!existsSync(ref), "run scripts/stitch-ref.mjs first");
      await page.setViewportSize(viewport);
      await setup?.(page);
      await seed(page, scan, extra);
      await page.goto(path);
      await page.waitForLoadState("networkidle");
      await prepare?.(page);
      const app = await capture(page);
      const d = await diff(page, app, readFileSync(ref));
      mkdirSync(join(OUT, name), { recursive: true });
      writeFileSync(join(OUT, name, `${screen}.png`), app);
      writeFileSync(join(OUT, name, `${screen}.json`), JSON.stringify(d, null, 2));
      if (!measureOnly) expect(d.share, `${screen} @ ${name}: ${(d.share * 100).toFixed(2)}% pixels differ`).toBeLessThanOrEqual(TOLERANCE);
    });
  }
}

// Accessibility (English and Kannada) and Kannada fit: no sideways scroll, no clipped text, no serious axe violation.
for (const { screen, path, scan, extra, setup, prepare } of SCREENS) {
  for (const lang of ["en", "kn"] as const) {
    test(`@stitch a11y ${screen} ${lang}`, async ({ page }, info) => {
      test.skip(info.project.name === "m412", "360 px and desktop cover the narrow and wide layouts");
      await setup?.(page);
      await seed(page, scan, extra);
      await page.evaluate((l) => localStorage.setItem("rahasya.lang", l), lang);
      await page.goto(path);
      await page.waitForLoadState("networkidle");
      // The preparation steps use English names, so Kannada is checked on the screen as it loads.
      if (lang === "en") await prepare?.(page);
      else if (screen === "review_nutrition_label") await page.locator('input[type="file"][capture]').setInputFiles({ name: "label.jpg", mimeType: "image/jpeg", buffer: await labelPhoto(page) });
      await page.locator("main").waitFor();
      if (screen === "review_nutrition_label") await page.locator('main img').waitFor();
      await page.addStyleTag({ content: FREEZE_CSS });
      await page.evaluate(() => document.fonts.ready);
      const fit = await page.evaluate(() => ({
        sideways: document.documentElement.scrollWidth - document.documentElement.clientWidth,
        clipped: [...document.querySelectorAll<HTMLElement>("main button, main a, main h1, main h2, main h3, main p, header h1, nav a span")]
          .filter((e) => e.offsetParent && !e.closest(".sr-only") && !e.classList.contains("sr-only") && !e.classList.contains("truncate") && e.scrollWidth > e.clientWidth + 2 && getComputedStyle(e).display !== "inline")
          .map((e) => (e.textContent ?? "").trim().slice(0, 40)),
      }));
      expect(fit).toEqual({ sideways: 0, clipped: [] });
      if (lang === "kn") await expect(page.locator("header").first()).toContainText(/[ಀ-೿]/);
      const axe = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa"]).analyze();
      const serious = axe.violations.filter((v) => v.impact === "serious" || v.impact === "critical");
      expect(serious.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).slice(0, 3).join(" | ")}`)).toEqual([]);
      await info.attach(`${screen}-${lang}`, { body: await page.screenshot({ fullPage: true }), contentType: "image/png" });
      if (lang === "kn" && info.project.name === "m360") await page.screenshot({ fullPage: true, path: join(OUT, "m360", `${screen}.kn.png`) });
    });
  }
}
