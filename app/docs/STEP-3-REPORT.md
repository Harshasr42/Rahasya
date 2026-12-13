# Step 3 report — T3 claim check + F3 child flags (2026-12-13)

## Sources read (official text, downloaded and read in full where used)
- FSSAI (Advertising and Claims) Regulations 2018, compendium Version IV (14.12.2022): Schedule I (as substituted by
  F. No. Std/SP-08/A-1.2019/N-03, 13 Dec 2022), regulations 5 and 6. **Sugars "low" is 5 g/100 g (solids) / 2.5 g/100 ml
  (liquids)**. The "6 g" figure in some search snippets is not in this version.
- FSS (Labelling and Display) Regulations 2020, compendium Version IV (23.09.2022): Schedule II (mandatory
  declarations: caffeine, sweeteners) and 5(3)(e)(i) (fat = 9 kcal/g).
- WHO Guideline for complementary feeding of infants and young children 6–23 months (2023), Recommendation 5, p. 32.

## Built
- **`src/data/refs/claimRules.ts`** (status `verified`, citations per row): energy low/free, fat low/free, saturated
  fat low/free, cholesterol low/free (with the saturated-fat and ≤ 10 % energy conditions), trans fat free (with the
  edible-oil 1 g exception), sugars low/free, sodium low/very low/free, fibre source/high (also per 100 kcal), plus
  regulation 6(1) no added sugar and 6(2) no added salt, using the regulation's own example words.
  Left out on purpose: protein, vitamin and mineral claims (they need RDA values), omega-3/MUFA/PUFA/DHA, probiotics,
  GI, lactose and gluten.
- **`src/nutrition/claims.ts`**: `claimId` (Schedule II synonyms) and `checkClaims(claims, nutrients, ingredients)` →
  `consistent` / `does_not_match_label` / `cannot_check` (with a reason), keeping the printed value, the limit and the
  citation. Uses the label's per 100 g/ml column, or per serving × 100 ÷ serving. Comparative claims ("30 % less")
  and claims with no rule always give `cannot_check`. `valueOf` is now exported from `sanity.ts` and reused.
- **`src/data/refs/childRefs.ts`** + **F3 in `src/family/productFit.ts`**: a new `child` reason, always **Check**
  (never Avoid), for children only:
  - `label_warning`: the label's own "not recommended for children" words, quoted ("infants" only applies under 1 year)
  - `sweetener`: acesulfame K (INS 950), aspartame-acesulfame salt and saccharin. FSSAI requires "Not recommended for
    children" for these. Aspartame alone (only "children with seizure disorders"), sucralose, neotame and stevia are
    **not** flagged over age 2.
  - `caffeine`: caffeine is listed. Citation: FSSAI requires "CONTAINS CAFFEINE" on such packs. The beverage-standard
    caution was not read, so it is not used.
  - `under2_sweetener` / `under2_sugar`: WHO Recommendation 5 (c, and a/b). This needs a known age under 2; the 1–3
    age band alone never counts as under 2. Maltodextrin is not counted as a sugar.
- **UI**: `fitLine` gets one case for the new `child` reason. Messages `fit.child.*` are in en and kn. **The Kannada
  needs a native review.**
- **E2E**: new `tests/e2e/fit.spec.ts` (`@fit`, 3 tests). A new visual test, "who-is-this-for fit card", in
  `visual.spec.ts` saves screenshots to `testdata/visual-qa/{m360,m412,d1366}/product-fit-card.png`.

## Moved to step 4 (needs T1)
Claims are not read from packets yet: T1 adds `claims[]` in step 4. So the claim-check UI (in collapsed Details) and the
pre-filled Rahasya Connect `misleading_claim` concern move to step 4, where they can be shown and E2E-tested. There is
no `@claims` E2E yet.

## Verification (exact)
- `npx vitest related --run` over the changed files: 35 files, **440 passed**.
- Full gate:
  - `npm run typecheck`: 0 errors
  - `npm test`: 97 files, **1156 passed**
  - `npm run lint`: 0 errors, 1 warning (`src/lib/camera.test.ts:112`, which this step did not change)
  - `npm run build`: succeeded
- `npm run build:e2e`, then `npx playwright test --grep "@journey|@family|@fit|@claims" --project m412`:
  - First run: 50 passed, 2 skipped, 1 failed. FT-02 failed on a test locator: the state chip also holds the icon's
    ligature text. The test was fixed.
  - Re-run of `@fit`: **3 passed**.
- Visual "fit card" test at m360/m412/d1366: **3 passed** (axe: 0 serious/critical; no horizontal overflow).
- Not run: the rest of `@visual`, the full E2E suite, 21st `check` (the component change is a single switch case;
  FitCard was checked in step 2) and screenshots of child-flag rows (the sample fixtures have no sugar or sweetener in
  their ingredients; the unit tests cover them).
