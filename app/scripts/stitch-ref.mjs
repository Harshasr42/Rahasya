// One-off: render the approved Stitch export (13 code.html files) into reference PNGs.
// The export is read in place and never written. Output: ../testdata/stitch-ref/<width>/<screen>.png
// Usage: node scripts/stitch-ref.mjs "<path to stitch_rahasya_family_nutrition_assistant>"
// Needs network: the export loads Tailwind and Google Fonts from their CDNs.
import { chromium } from "@playwright/test";
import { readdirSync, mkdirSync, existsSync } from "node:fs";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { STITCH_VIEWPORTS, FREEZE_CSS } from "../tests/e2e/stitch-capture.mjs";

const src = process.argv[2];
if (!src || !existsSync(src)) {
  console.error("Usage: node scripts/stitch-ref.mjs <stitch export folder>");
  process.exit(1);
}
const out = resolve(import.meta.dirname, "../../testdata/stitch-ref");
const screens = readdirSync(src, { withFileTypes: true }).filter((d) => d.isDirectory() && existsSync(join(src, d.name, "code.html"))).map((d) => d.name);

const browser = await chromium.launch();
try {
  for (const [name, viewport] of Object.entries(STITCH_VIEWPORTS)) {
    mkdirSync(join(out, name), { recursive: true });
    const ctx = await browser.newContext({ viewport, deviceScaleFactor: 1, locale: "en-IN", timezoneId: "Asia/Kolkata", reducedMotion: "reduce" });
    for (const screen of screens) {
      const page = await ctx.newPage();
      await page.goto(pathToFileURL(join(src, screen, "code.html")).href, { waitUntil: "networkidle" });
      await page.addStyleTag({ content: FREEZE_CSS });
      await page.evaluate(async () => {
        await document.fonts.ready;
        await Promise.all([...document.images].map((i) => (i.complete ? null : new Promise((r) => { i.onload = i.onerror = r; }))));
      });
      await page.screenshot({ path: join(out, name, `${screen}.png`), fullPage: true, animations: "disabled", caret: "hide" });
      console.log(`${name}/${screen}.png`);
      await page.close();
    }
    await ctx.close();
  }
} finally {
  await browser.close();
}
