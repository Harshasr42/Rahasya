# Step 2 report — T2 cross-checks + F1 "Who is this for?" (2026-12-13)

## Built
- **T2 (SANITY_V2)** `src/nutrition/sanity.ts`: new checks of the label against itself, each with rounding tolerance and
  the exact printed values in `detail`:
  `columns_disagree`, `energy_units_disagree`, `salt_sodium_disagree`, `net_vs_serving_impossible`,
  `allergen_statement_not_in_ingredients`, `allergen_in_ingredients_not_in_statement` (split from the plan's single
  `allergen_statement_vs_ingredients` so each gets one clear sentence), `veg_mark_conflict`.
  `checkSanity(nutrients, ingredients, label?)`: the statement / veg-mark checks run only when T1 supplies `label`
  (step 4); the column, unit and net checks already run on today's data.
- **Accuracy fix (shared by alerts and diet)** `src/data/refs/dietTerms.ts` (RAHASYA-TERMS-2): "cocoa butter",
  "coconut milk" and similar phrases no longer count as milk; "peanut butter" stays peanut; "buttermilk" added to milk
  and vegan. Before this, a milk-allergic member would have been told to avoid dark chocolate because of cocoa butter.
- **F1** `src/family/productFit.ts`: Avoid / Check / Fits per member. The only limits used come from
  `resolveReference` (the member's own number or WHO); "over limit" means logged today (at least) + this portion is over
  that limit. No invented thresholds. Children never get adult WHO values.
- **UI** `FitCard` in `src/app/product/CalculatePortion.tsx`, below the product card, only when the family has members:
  one row per member (name, state chip, one sentence), all reasons behind one "All reasons (n)" expander. Existing tokens only.
- Messages `fit.*` and `sanity.*` (en + kn; **the Kannada needs a native review**).

## Verification
- `npx vitest related` over the changed files: 35 files, 418 tests passed (includes the new sanity V2 cases, 19 productFit
  cases, labelIntel phrase cases and message parity).
- `npm run typecheck`: 0 errors. ESLint on the changed files: clean. 21st `check` on FitCard: 0 errors and 0 warnings; one
  suggestion (13 px icon size, kept to match the existing chips).
- Not run, by plan: full gate, E2E, screenshots and axe. They run once after Step 3 (with a new `@fit` E2E).

## Left for later steps
- The sanity banner still sits in the top notices; moving it into collapsed Details goes with the T6 trust line (step 6).
- F2's "today so far" sentence already shows inside the over-limit reason; the fuller F2 work is step 4.
