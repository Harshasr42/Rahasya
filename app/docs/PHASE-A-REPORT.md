# Phase A report — Foundation and redesign (2026-12-06, branch `final-build`, fast mode)

Wrapped up in **fast mode** at the user's request: the essentials are done and tested; short versions of the docs; people- and phone-dependent checks are marked pending.

## Done
- **On-stage scan errors: root causes fixed, each with a test** (ISSUES.md):
  - public lookups failed closed (503 on every scan) when the shared limiter was unreachable on the host → per-instance fallback limiter;
  - no camera reading without BarcodeDetector (iOS Safari, Windows Chrome) → self-hosted zxing-wasm;
  - dead photo button when Turnstile can't sign in → plain message plus manual entry;
  - unhandled rejections in ScanScreen → guarded;
  - duplicate scans, and the camera left running after leaving → fixed;
  - http pages → plain message.
- **Multi-source product discovery** (the user's added brief): `src/products/productDiscovery.ts`.
  - Sources run in parallel, each with its own timeout and isolation.
  - Alternate forms of the same GTIN are tried; a failure is never reported as "not found".
  - Store codes go to the store master.
  - "Not found" now opens a **recovery flow**: label photo with the barcode linked, search, re-check digits, type the values. A hand-typed record is kept on the device as "added by you".
  - Sources considered and why: `docs/product-sources.md`.
- **S3 barcode symbology** (`src/products/barcode.ts`): check digits for EAN-13, EAN-8, UPC-A, UPC-E and GTIN-14; shop codes (prefixes 20–29, and 4–7-digit codes) accepted; table-driven tests.
- **SANITY_V1** (`src/nutrition/sanity.ts`):
  - an approximate energy check that allows for fibre, polyols and rounding, plus hard checks;
  - flags but never rejects; suspicious records are never ranked;
  - the Glucon-D regression runs on the real captured record;
  - high-fibre and polyol products are not flagged.
- **"Name not in record"**, plus a name you add on the device, labelled "Name added by you" (Dairy Milk).
- **Light redesign**:
  - new tokens (ivory, white, charcoal, leaf green, saffron), with the old ones renamed by meaning across all screens;
  - glows, glass, noise and ink borders removed;
  - new components in `ui.tsx`: BottomNav, Sheet with drag-to-dismiss, ConfirmDialog, ErrorState, EmptyState, Skeleton, TextField, StatusPill, NavRow and Page;
  - **5-tab navigation** (Scan / Compare / Family / Saved / More) with new hubs `/compare`, `/saved`, `/more` and `/about`;
  - View Transitions; reduced motion honoured.
- **Tests**:
  - Playwright set up: `playwright.config.ts`, with the suites `tests/e2e/{visual,journeys,repeat,perf}.spec.ts`;
  - `tests/SCENARIOS.md` (short version);
  - `ISSUES.md`;
  - DESIGN.md rewritten as a token summary.

## Numbers (TRACEABILITY.md)
| Check | Result |
|---|---|
| Unit tests | 251 → **330** passed |
| `tsc` | ✓ |
| `eslint` | 0 problems |
| `next build` | ✓ |
| Secret scan | 0 hits |
| E2E visual + journeys, 3 widths | **111 / 111** |
| 10× repeat suite | **30 / 30** |
| axe (serious or critical) | 0 |
| Horizontal overflow | none |

Performance baseline (emulated mid-range Android): from Find to an interactive Quick View takes 2.5–4.0 s.

## Safeguards
| Safeguard | How it was met |
|---|---|
| **S3** | Met: unit tests plus E2E SC-07 and SC-08 |
| **S6** | Baseline met: screenshots for 13 screens × 3 widths in `testdata/visual-qa/`, with axe and overflow checks. Findings fixed: pill overflow, a malformed `<dl>`, and an unlabelled input. The final real-phone pass is in Phase E |
| **S7** | **Pending.** It needs team members who didn't build the app |
| **S8** | Met: every critical Scan/Compare/Family/Saved/More journey in SCENARIOS.md has a passing E2E test |
| **S4** | No new authenticated routes. The barcode route stays public data, rate-limited and Zod/regex-validated |

## Changed files (main)
- **New:**
  - `src/products/{barcode,productDiscovery,userNames}.ts` and their tests;
  - `src/nutrition/sanity.ts` and its test;
  - `src/lib/barcodeReader.ts`;
  - `public/vendor/zxing_reader-3.1.8.wasm`;
  - `src/app/{compare,saved,more,about}`;
  - `tests/e2e/*`;
  - `scripts/secret-scan.mjs`;
  - docs.
- **Changed:**
  - `globals.css`, `ui.tsx`, `layout.tsx` and `page.tsx`;
  - BarcodeScreen, ScanScreen and ProductScreen;
  - the barcode route, `lib/server.ts` (fallback limiter), `alternatives.ts` and `candidates.ts` (suspicious records excluded and counted);
  - token renames in every screen;
  - `en.json`;
  - `package.json` (added `zxing-wasm`, `@playwright/test` and `@axe-core/playwright`).

## Open issues / pending
- **Needs a real device:** iPhone and Android camera reading (zxing and native).
- **Needs the deploy host:** service key, `fn_hit_ip`, the Turnstile hostname, and the extraction keys.
- **Not yet tested live:** photo → AI, because there are no label photos.
- **Phase B:** the Compare matches are too broad (Boost → "Gits Khatta Dhokla", via the broad OFF category `beverage-preparations`), and there is no "Why this?" panel yet.
- **Leftovers:**
  - some older screens (Choose, Family, Retail, Journey) are reskinned through tokens but not yet re-laid-out;
  - `ManualEntry` has hard-coded aria-labels;
  - the impeccable finish review was not run (fast mode). I reviewed the screenshots myself.

## Next steps (user's priority order)
1. **Phase C: Family Lens** (profiles, references, daily log, the green/amber/red dashboard, "Who is this for?").
2. Phase B (part): Compare with the "Why this?" panel.
3. Phase D: AI bill summary; Kannada WhatsApp assistant (needs the Sarvam key and the Meta test number and token).
4. Last: mobile app, PWA, optional family cart and weekly report, migrations, deploy and merge, each with approval.

## How to rerun
```
npm run typecheck && npm test && npm run lint && npm run build && node scripts/secret-scan.mjs
npx playwright test --grep "@visual|@journey"
npx playwright test --grep @repeat --project m412
```
