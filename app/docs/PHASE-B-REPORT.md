# Phase B report — complete (fast mode) — 2026-12-06

## Done
- **"Why this?" panel** and **two-product A/B compare** (earlier commits `591ab79`, `a60a874`).
- **Saved, offline** (`src/lib/snapshots.ts`): saving writes a full snapshot (product, nutrition with provenance,
  ingredients, allergen tags, SANITY result, saved date) to IndexedDB `rahasya-saved`. Reopening a saved product uses it
  with no network and shows "Saved copy from <date>" (stale wording when old) plus "Check for newer data". Unsave,
  remove and **Clear all** delete snapshots; history stays. Old identifier-only stars are back-filled the first time
  they open online (the one-time migration); tamper checks on recents are kept and snapshots are validated on read.
- **Label intelligence** (`src/nutrition/labelIntel.ts`, `components/LabelIntel.tsx`, refs in `src/data/refs/`):
  - allergens in exactly 4 states (declared present / declared "may contain" / not found in the available ingredient
    information / not enough information), from ingredient words, OFF allergen + trace tags, and sulphite INS numbers;
    family members' allergens sort first and are named; matching runs on the device;
  - diet (veg, egg, Jain, vegan) for diets set on family members, same 4 states; never "fits"/"Jain-compliant";
  - ingredient decoder: INS/E numbers → name + Codex functional class; sugar-name count; no harm claims;
  - teaspoons: "≈ N tsp total sugar in this portion" (÷ 4 g, nearest ½), added sugar separately.
  - Each ref file has source URL, version, date and status **"transcribed"** (to be re-checked against the source).
- **PWA**: `app/manifest.ts`, icons, `public/sw.js` (app shell pages + `/_next/static`, icons, vendor only; never
  /api, RSC, cross-origin or non-GET), registered in production only.

## Not shipped / limits
- **Label-claim check**: not shipped. The plan allows a claim type only after its threshold is verified against the
  exact FSSAI clause; that verification has not been done.
- FSSAI additive schedule file: not shipped separately; INS functions come from Codex CXG 36-1989 (same numbering).
- Compare prefetch / bounded cache / staged loading line: not done (fast mode).
- SANITY's own sugar list still lives in `sanity.ts` (unchanged to keep SANITY_V1 stable).

## Safeguards
- S4: no new server route. S6: Quick View + Saved screenshots re-taken at 360/412/1366, axe 0 serious/critical.
- S8: SV-01..04, LI-01..03, PWA-01/02 pass. Privacy: unit test proves sw.js never caches /api or touches storage.

## Numbers
tsc ✓ · vitest 464 · eslint 0 · build ✓ · secret scan 0 · Playwright 263/264 (1 flaky under load, passes alone).
