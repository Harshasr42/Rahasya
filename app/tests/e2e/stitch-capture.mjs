// Shared capture settings so the Stitch references and the app screenshots are taken identically.
export const STITCH_VIEWPORTS = {
  m360: { width: 360, height: 760 },
  m412: { width: 412, height: 915 },
  d1366: { width: 1366, height: 800 },
};

// Freeze motion and the caret; the Stitch scan-tab pulse and enter animations would otherwise vary per frame.
export const FREEZE_CSS = `*,*::before,*::after{animation:none!important;transition:none!important;caret-color:transparent!important}html{scroll-behavior:auto!important}`;
