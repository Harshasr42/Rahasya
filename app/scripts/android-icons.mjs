// Launcher icons and splash screens for android/, drawn from the app's existing maskable icon.
// Usage: node scripts/android-icons.mjs
import { chromium } from "@playwright/test";
import { readdirSync, readFileSync, writeFileSync, existsSync } from "node:fs";
import { join, resolve } from "node:path";

const root = resolve(import.meta.dirname, "..");
const res = join(root, "android/app/src/main/res");
const icon = `data:image/png;base64,${readFileSync(join(root, "public/icons/icon-512-maskable.png")).toString("base64")}`;
const SURFACE = "#F8F7F0";
const DENSITY = { mdpi: 1, hdpi: 1.5, xhdpi: 2, xxhdpi: 3, xxxhdpi: 4 };

const browser = await chromium.launch();
const page = await browser.newPage();
async function png(file, w, h, body) {
  await page.setViewportSize({ width: w, height: h });
  await page.setContent(`<body style="margin:0;width:${w}px;height:${h}px;display:flex;align-items:center;justify-content:center;background:transparent">${body}</body>`);
  writeFileSync(file, await page.screenshot({ omitBackground: true }));
}
const img = (size, radius = 0) => `<img src="${icon}" style="width:${size}px;height:${size}px;border-radius:${radius}">`;

for (const [d, k] of Object.entries(DENSITY)) {
  const dir = join(res, `mipmap-${d}`);
  await png(join(dir, "ic_launcher.png"), 48 * k, 48 * k, img(48 * k, "18%"));
  await png(join(dir, "ic_launcher_round.png"), 48 * k, 48 * k, img(48 * k, "50%"));
  await png(join(dir, "ic_launcher_foreground.png"), 108 * k, 108 * k, img(90 * k));
}
for (const dir of readdirSync(res).filter((n) => n.startsWith("drawable"))) {
  const file = join(res, dir, "splash.png");
  if (!existsSync(file)) continue;
  const head = readFileSync(file).subarray(16, 24);
  const [w, h] = [head.readUInt32BE(0), head.readUInt32BE(4)];
  await png(file, w, h, `<div style="position:fixed;inset:0;background:${SURFACE}"></div><div style="position:relative">${img(Math.round(Math.min(w, h) * 0.28), "22%")}</div>`);
}
await browser.close();
writeFileSync(join(res, "values/ic_launcher_background.xml"), `<?xml version="1.0" encoding="utf-8"?>\n<resources>\n    <color name="ic_launcher_background">#1F7A4D</color>\n</resources>\n`);
console.log("Android icons and splash written.");
