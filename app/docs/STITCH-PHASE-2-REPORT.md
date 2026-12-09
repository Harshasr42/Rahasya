# RAHASYA — Stitch rebuild, Phase 2 report (2026-12-08)

Nothing is committed or pushed. Phase 3 has not been started.

## 1. Screens

| Screen | Status |
|---|---|
| Home Dashboard | Corrected |
| Scan Food | Implemented |
| Review Nutrition Label | Implemented |
| Review Nutrition Details | Implemented |
| Calculate Portion | Implemented |

## 2. Quality gate

| Check | Result |
|---|---|
| TypeScript | clean |
| Lint | clean |
| Unit tests (incl. API routes, parity) | 886 passed, 69 files |
| Production build | ok |
| Secret scan of diff and new files (pattern search) | no match |
| `@journey` + `@entry`, m360 / m412 / d1366 | 216 passed, 6 skipped (LI-01, LI-02) |
| Other E2E (not visual, stitch, live, repeat) | 87 passed, 3 skipped (RC-01) |
| `@stitch` at the 2 % tolerance | **7 of 15 comparisons pass, 8 fail** (reasons in §4) |
| `@stitch a11y` (axe serious/critical, EN + KN, 360 and 1366) | 20 passed |
| `@visual` | **not run**: it overwrites `testdata/visual-qa` |
| `@live`, `@repeat`, real phone | not run |

No paid AI call was made. No migration or database write was run.

## 3. Screenshot comparison (share of differing pixels)

References: `testdata/stitch-ref` (not regenerated). Captures: `testdata/stitch-diff` (JSON per screen has pixel counts).

| Screen | 360 | 412 | 1366 | Height difference (360/412/1366) |
|---|---|---|---|---|
| Scan Food | 1.71 % (8,490 px) | 1.58 % (8,741) | 0.51 % (9,048) | 0 / 0 / 0 |
| Calculate Portion | 1.36 % (7,907) | 1.18 % (7,536) | 0.41 % (8,515) | 0 / 0 / 0 |
| Review Label | 3.49 % (15,703) | 3.58 % (17,812) | 1.24 % (20,560) | 0 / 0 / 0 |
| Review Details | 15.32 % (104,358) | 13.98 % (104,863) | 6.10 % (150,323) | +56 / +40 / +40 px |
| Home | 12.78 % (93,181) | 9.50 % (73,885) | 3.57 % (89,642) | -80 / -48 / -28 px |

None of these is pixel-perfect. The captures were taken with a stub in place of the human-check widget.

## 4. Causes

**Home.** Previously recorded as 48 % / 25 % / 4.6 % (the widths in the brief were listed in a different order).
Fixed: header title wrapping (the 360 px shift), missing third line on recent checks, "1,420 / 2,000 mg" format,
and a real bug where a product logged on an earlier day read "Scanned only". Row-band measurement shows the
remaining large difference starts at the second recent check: the export draws a "Needs attention" box there which
the app has no data for, so everything below moves up. Smaller bands: member note text, status pill, count 3 vs 2.

**Review Details.** The extra height is the "need review" safety line. With those rows cut out of the capture, the
difference is 0.62 % / 0.60 % / 0.19 %. Fixed during the phase: row height (1.5 px per row), empty human-check
space, and the names "Total carbohydrate" / "Dietary fibre".

**Review Label.** The photo area: the export's photo is behind Google sign-in (its reference shows a broken image),
the app shows a synthetic label. Plus the omitted "Detected label area" badge.

**Scan Food, Portion.** Avatar initials/colours and text anti-aliasing.

## 5. Image assets

`...\stitch_rahasya_family_nutrition_assistant\images` holds only screenshots (read, never changed):

| File | Screen |
|---|---|
| Background.png | home_dashboard |
| Background-1.png | family_lens |
| Background-2.png | individual_member_profile |
| Background-3.png | add_family_member |
| Background-4.png | scan_food |
| Background-5.png | review_nutrition_label |
| Background-6.png | review_nutrition_details |
| Background-7.png | calculate_portion |
| Background-8.png | choose_better |
| Background-9.png | product_comparison |
| Background-10.png | saved_alternatives |
| Background-11.png | daily_nutrition_tracking |
| Contextual Header.png + Main Scrollable Content.png | add_food |

**All 11 individual assets are still missing** (the `lh3.googleusercontent.com/aida/…` images), identified by URL prefix:

| Asset | URL id starts |
|---|---|
| Avatar Ananya | ALJJyrAfaTg |
| Avatar Rajesh | ALJJyrD4U29 |
| Avatar Aarav | ALJJyrAxObk |
| Avatar Kamala | ALJJyrC4J1d |
| Slurrp Farm cereal | ALJJyrBluWq |
| Quaker rolled oats | ALJJyrAZw6Q |
| NutriChoice biscuits | ALJJyrBcU0w |
| Epigamia yogurt | ALJJyrD-_Jo |
| Second alternative (choose_better, saved) | ALJJyrBFU6m |
| Captured label photo | ALJJyrCwB64 |
| Saved-screen basket illustration | ALJJyrDU38v |

No download was attempted. To add them, save each image into one folder with the asset name.

## 6. Decisions for the owner

These follow from the brief or the export, and each removes something a user could see before.

1. **Front-of-pack and ingredients photos** (`PhotoSlots`) are no longer offered. Only the nutrition photo was ever sent to extraction.
2. **Label intelligence** (teaspoons, allergens, ingredient decoder), **Rahasya Connect** and the **trust panel** are not shown. Code is kept.
3. **Retail Connect** and **More** have no link from the five tabs (reachable by URL only). **Compare** is reached from Choose Better and `/compare`.
4. **Per-row "Confirm"** is replaced by the single "Confirm Nutrition Details". Rows needing review must still be edited one by one.
5. **Verification panel**: in the check-against-database flow the existing side-by-side panel is still shown above the new badges, because removing it would remove the per-value choice (G1 defers the new table).
6. **"Detected label area"** badge omitted (see §4).
7. `/scan` now opens Scan Food once nothing is waiting for review; `?review=1` reopens the details.
8. Glare and resolution warnings are no longer shown (G6).
9. `WhoIsThisFor`, `PhotoSlots` (component), `ConcernLink`, `RahasyaConnect`, `TrustPanel` are now unused by Phase 2 screens; none deleted.

## 7. Found and fixed on the way

- `en.json` in the last commit had two `basis` blocks, so `basis.per_100g` and related labels showed as raw keys. Merged; a test now guards it.
- Screens with their own heading got a second `h1` from the new header.

## 8. Privacy data management

Export, delete and consent behaviour are unchanged. Page: `/more/privacy`, still linked from the Family screen and
from `/more`. There is no More tab or profile menu (G5), so once Family is rebuilt it needs a new approved entry
point; until then this is an accessibility limitation. Photos stay in memory only (test PH-08). "Save Calculation"
stores the product record and chosen portion on the device (IndexedDB); it logs nothing.

## 9. Kannada

Every key used by the five screens exists in both languages with matching placeholders; no clipping or sideways
scroll at 360 and 1366 px. **638 English keys outside these screens still have no Kannada** (they fall back to
English; the test stops that number growing). All new Kannada is machine-drafted and needs native review.

## 10. Known limitations

- Crop uses a fixed inset frame; zoom in to crop tighter. The frame cannot be dragged.
- Editing product name or brand is kept on the device only (no server route).
- Barcode, search-only, manual-entry, Family, Saved and Compare screens are not yet restyled.
- Extraction was tested with a mock only; camera and Turnstile need a real-phone run.

## 11. Follow-up fixes (2026-12-09)

Found by checking the Phase 2 screens against the context and validation rules; all were gaps in the work above.

- Home's insight card ignored the portion chosen on Calculate Portion.
- The back arrow on Review Details and Review Label discarded the current product.
- Only the first four family members could be chosen on Scan Food and Calculate Portion.
- "Save Calculation" failed for a hand-typed, device-only product (new recent kind `local`).
- A 0 portion could be added to the food log.
- Some dropdown names were English in Kannada mode.

Tests: `tests/e2e/context.spec.ts` CX-01..04 (12 runs passed); `@journey|@entry|@family|@verify` 261 passed, 6 skipped.
Targeted unit tests (messages, recents, snapshots, productView) 38 passed; the full gate in §2 has not been rerun.
`@stitch` figures in §3 are unchanged.

**Owner note (2026-12-09):** sample mode is not wanted in the real app. Not yet removed. No screen links into it;
it starts only from a `?fixture=` address. Removal affects the scan, barcode, search, retail and compare flows and
the E2E tests that currently use it to avoid paid AI and live data.


## 12. Completion review (2026-12-09)

This section replaces the figures in §2, §3 and §5 where they differ.

### Sample mode: production guard

**Finding.** Yes, it could be switched on in a production build: `?fixture=` on `/scan`, `/barcode`, `/search` and
`/retail`, plus state and history an earlier sample visit left on the device.

**Fix.** One switch, `src/fixtures/gate.ts`: off whenever `NODE_ENV=production`, unless the build sets
`NEXT_PUBLIC_ALLOW_FIXTURES=1`. The four screens read `?fixture=` through it; stored sample state, sample history
and sample offline copies are ignored. `next dev` is unchanged.

- Playwright now needs `npm run build:e2e` (flags in `tests/e2e/e2e.env`). `npm run build` is the real build.
- **Never set that variable on a deployment.**
- Proof: `src/fixtures/gate.test.ts`, and `tests/e2e/prod-guard.spec.ts` (15 passed on a plain build; run on the
  fixture build as a control, all 5 cases fail).

**Cleanup left.** Sample code and data are still in the bundle. Sample food-log entries already on a device are not
filtered. `DEMO.md`, `GUIDE.md` and `README.md` still describe "More → Samples": **the offline demo fallback in
`DEMO.md` no longer works on a production build.** The live Scan Food viewfinder still draws Stitch's illustrative
"Sample label guide" values; that is part of the approved design, not sample mode.

### Gate on the final code

| Check | Result |
|---|---|
| TypeScript; project-wide lint | clean; clean |
| Full unit suite | 899 passed, 71 files |
| Production build; E2E build | ok; ok |
| E2E except `@visual`, `@stitch`, `@live`, `@repeat`, `@prodguard` | 315 passed, 9 skipped |
| `@prodguard` on the production build | 15 passed |
| `@stitch` | 27 passed (includes axe EN/KN), 8 over 2 % (below), 40 skipped by design |
| Secret pattern search of diff and new files | no match |
| `@visual`, `@live`, `@repeat`, real phone | not run |

### The 15 screenshot comparisons

Fixed (real deviations): card shadow (Tailwind v4's `shadow-sm` is heavier than the export's v3 one) and the search
placeholder colour (`#6b7280` in the export). Corner brackets on Scan Food and Review Label are untouched.

| Screen | 360 | 412 | 1366 | What still differs |
|---|---|---|---|---|
| Scan Food | 0.56 % pass | 0.50 % pass | 0.15 % pass | Avatar initials/colours |
| Calculate Portion | 0.70 % pass | 0.53 % pass | 0.19 % pass | Avatars; Trans fat pill; "30" a few px right |
| Review Label | 3.00 % fail | 3.09 % fail | 1.09 % pass | Photo area; "Detected label area" badge |
| Review Details | 14.72 % fail | 13.45 % fail | 5.93 % fail | "need review" line adds 56/40/40 px and shifts what follows |
| Home | 12.31 % fail | 9.02 % fail | 3.42 % fail | See below; page is 80/48/28 px shorter |

Result: 7 pass, 8 fail. None of the remaining items was changed, for these reasons:

- **Home, NutriChoice card:** no "Needs attention" box, because the app has no such comparison data for it. This is
  most of the difference.
- **Home, Ananya pill:** app "Approaching", export "On track" (14 of 25 g). The app's rule marks 50–100 % of a limit
  as caution (`src/nutrition/familyStatus.ts`). **Owner decision.**
- **Home, other:** "Portions logged" 3 (export says 2, but shows three members with logs); Epigamia says "Logged"
  where the export says "Official reference" (no such data); no unread dot on the bell (no notifications).
- **Calculate Portion, Trans fat:** app "Not declared", export "Unavailable". The app states the engine's reason.
  **Owner decision.**
- **"30":** the reference was rendered on desktop, where a number input reserves room for spinner arrows.
- **Avatars:** the export's own Scan Food and Home disagree (RJ/RA, KM/KA, colours); the app matches Home.
- **Review Label:** the reference shows a broken image where the app shows the test photo; badge omitted (§4).

### Images, Kannada, extraction

- **Images:** all 11 still missing. Names, URLs and screen references: `docs/STITCH-MISSING-ASSETS.md`.
- **Kannada, five screens:** every key present with matching placeholders, no hardcoded text found, and the 360 px
  captures show Kannada throughout. Latin script remains only in product, brand and member names, units and
  "Vision AI". Wording is machine-drafted and **needs native review**.
- **Extraction, mocked only:** route tests (`scanRoutes.test.ts`, extractor mocked), value mapping
  (`extraction.test.ts`) and, new, the Gemini adapter with the network stubbed (`gemini.test.ts`: request shape,
  model fallback, refusal, bad output, timeout). The Claude fallback adapter has no test of its own.
- **Live AI: not verified.** No paid call was made, so real label accuracy, the real response schema and the model
  names in the environment are unproven.

### Later task: Android device validation

On a real Android phone, with a production build over HTTPS:

1. Camera permission (allow, deny, deny then allow); capture, retake, gallery upload.
2. Crop, rotate and zoom by touch; a large photo does not crash the tab.
3. Turnstile completes; one real extraction per label type (needs approval for the paid calls).
4. Barcode scanning, and camera released when leaving the screen.
5. Back gesture keeps the current product; keyboard does not cover inputs; portion input is centred.
6. Install as PWA, reopen offline, Kannada fonts render.

### Handoff: needed before Phase 3

1. Owner approval of the diff (nothing is committed).
2. Decisions in §6, and the two above (Ananya status rule, Trans fat wording).
3. The 11 images.
4. Permission and keys for one live extraction run; a real phone.
5. A Kannada reviewer.
6. The 39 modified `testdata/visual-qa` PNGs, still left as they were.
