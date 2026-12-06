# Phase B report (partial, fast mode) — 2026-12-06

## Done
- **"Why this?" panel** (`src/components/WhyThis.tsx`) under every suggested alternative. It is built only from the real pipeline data:
  - source and retrieval date, with freshness;
  - the exact category, with a warning when a broader parent category had to be used (this explains the Boost → "Gits Khatta Dhokla" case, a mis-tagged community record);
  - per-100-g basis only;
  - the goal;
  - the same product in another pack is excluded;
  - the matching, fetched, evaluated and qualified counts;
  - records left out as inconsistent by SANITY_V1, which is also counted in the coverage line;
  - the true rank order: checked catalogue first, then the biggest difference, then fewer trade-offs, then more values declared;
  - trade-offs and reliability.
- E2E CP-01 opens the panel and checks its contents at 360 / 412 / 1366 px.

## Not done yet (moved to the end by the user's priority order)
- Two-product A/B compare at `/compare`; `compareTwo.ts`.
- Saved products in IndexedDB with offline reopen; PWA.
- Label intelligence: 4-state allergen and diet alerts, ingredient decoder, teaspoons, claim checks.
- Prefetching, and an honest staged loading line for compare.
