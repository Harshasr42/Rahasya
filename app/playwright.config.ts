// Playwright: E2E against the PRODUCTION build (next start), at the three widths the plan requires.
// Build first with `npm run build:e2e`: a plain `npm run build` has sample mode off and the fixture tests fail.
// Run: npx playwright test            (all)
//      npx playwright test --grep @visual   (S6 screenshots + axe)
//      REPEAT=10 npx playwright test --grep @repeat   (10× robustness)
import { defineConfig } from "@playwright/test";

const PORT = Number(process.env.E2E_PORT ?? 3200);

export default defineConfig({
  testDir: "tests/e2e",
  outputDir: "../testdata/e2e-results",
  timeout: 45_000,
  expect: { timeout: 8_000 },
  fullyParallel: true,
  workers: 4,
  retries: 0,
  reporter: [["list"]],
  use: {
    baseURL: `http://localhost:${PORT}`,
    trace: "retain-on-failure",
    reducedMotion: "reduce",
    // The PWA service worker would hide requests from page.route stubs; tests that need it opt back in.
    serviceWorkers: "block",
  },
  projects: [
    { name: "m360", use: { viewport: { width: 360, height: 760 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 } },
    { name: "m412", use: { viewport: { width: 412, height: 915 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 } },
    { name: "d1366", use: { viewport: { width: 1366, height: 800 } } },
  ],
  webServer: {
    command: `npx next start -p ${PORT}`,
    url: `http://localhost:${PORT}`,
    reuseExistingServer: true,
    timeout: 60_000,
  },
});
