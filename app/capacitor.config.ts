// The Android app: the static bundle from scripts/build-mobile.mjs in a WebView served from https://localhost.
// No server.url: the release app never loads a development server or a remote page.
import type { CapacitorConfig } from "@capacitor/cli";

const config: CapacitorConfig = {
  appId: "app.rahasya.nutrition",
  appName: "RAHASYA",
  webDir: "mobile-web",
  backgroundColor: "#F8F7F0",
  // Edge-to-edge: the page uses viewport-fit=cover and pads itself with env(safe-area-inset-*) (globals.css --inset-t/-b).
  plugins: { SystemBars: { insetsHandling: "css", initialViewportFitValueHint: "cover" } },
};

export default config;
