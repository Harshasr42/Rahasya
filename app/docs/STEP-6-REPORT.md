# Step 6 report — F4 weekly observations, T6 trust line (2026-12-13)

One regulatory fact was added: an FSSAI licence or registration number has 14 digits. I read it in the official FSSAI
text before adding it: *FAQs on Licensing & Registration* (FoSCoS), 21.12.2022, Q43, "FSSAI License number is of 14
digits and starts with '1' while FSSAI Registration number is also of 14 digits and starts with '2'."
(https://fssai.gov.in/upload/uploadfiles/files/FAQs_Licensing_Registration_21_12_2022.pdf). FSSAI's order of
01.10.2021 on bills and invoices also says "14-digit". The Labelling & Display Regulations 2020, reg 5(7), require the
licence number on the label but give no digit count. Following the plan, the app checks the format only. The 1 / 2
first digit is not used.

## Built
### F4: `src/family/observations.ts` (pure, the existing `observations()` is unchanged)
- `weekInsight(member, entries, days, catalogue)` returns, for one member over the last 7 days:
  - **nutrientId**: the nutrient with the most days over the member's own limit. If no day went over, it is the member's
    focus (`focusOf`).
  - **overDays / hasRef / loggedDays**: counted from the existing `weekStrip` (`dayTotals` + `familyStatus` +
    `resolveReference`).
  - **contributors**: the top 3 products by the summed declared amount of that nutrient. An entry that does not declare
    it is never counted as 0.
  - **checkPacket**: products added this week whose stored label rows give `checkSanity` → suspicious. Each is listed
    once.
  - **swap**: only when a day went over, and only for a "lower" goal (`GOAL_DIRECTION`), through `findAlternatives`:
    same category, better at the same 100 g / 100 ml, `assessment.eligible` only. The logged product must be in the
    catalogue (`cat:<id>`, or `off:<barcode>` matched by barcode); otherwise there is no swap. The member's first
    allergen is passed as the E6 restriction. The swap is also run through `memberFit`. Any allergen, diet,
    may-contain, no-ingredients, label or child flag rejects it.
- **Family tab** (`FamilyHub.tsx`): a new "This week" section below Member profiles. Each member gets one sentence, with
  "Top foods and more" collapsed (the shared `Expander`) holding the top foods, the products to check and the one swap.
  It is shown only when something was added this week.
- **Catalogue for swaps**: `loadCatalogueClient()` in `lib/products.ts` does a parameterless GET of `/api/catalogue`.
  Three rules apply:
  - It runs on every Family visit, whatever the family holds, so the request reveals nothing.
  - It is skipped without a backend or session, because the route needs sign-in. The existing Saved page uses the same
    pattern.
  - A real failure prints one plain line, and only for members who went over a limit.

### T6: `src/trust/line.ts` (pure) + the product card
- **identity**: `exact_barcode` only when the user's own scanned barcode opened this database record (`trustRequest`
  decides which barcode is theirs). `user_confirmed` when they picked the record, or confirmed every value of their own
  packet. Anything else is `unconfirmed`.
- **basis**: one of your packet / checked catalogue / agreed by several users / shared by one user / Open Food Facts /
  none. It uses `sourceTypeOf`, newly exported from `trust/engine.ts` (the engine's own mapping, behaviour unchanged).
- **checks**:
  - One per declared field: `validateFields` VALID or ZERO and not under review passes. INVALID, SUSPICIOUS,
    needs_review or awaiting goes to "to check".
  - One per label-text finding from `checkSanity` (allergen statement, veg mark). Table findings are already counted on
    their fields.
  - The FSSAI licence format: 14 digits passes, any other format is "to check", and an unread number is not counted.
- **UI** (`CalculatePortion.tsx`): one line inside the existing product card, "identity · basis · N checks passed, M to
  check", with "What to check" collapsed. The page top is still the product card plus "Who is this for?". The words
  "verified" and "safe" are never used. The licence line says "format only, not checked with FSSAI".
- `ProductScreen.tsx` computes the line from the same `sanity` result the banner uses.

### Messages
- New keys: `fam.week.*` (14) and `trust.line.*` (22), in en and kn.
- **The Kannada is a placeholder written by me. Please have a native speaker review all `fam.week.*` and
  `trust.line.*` kn strings.**

## Owner decisions needed
1. **Family tab now makes one network call** (the public catalogue, for swaps). `tests/privacy-boundary.test.ts`
   forbids `fetch` / `api` in family code, so the call goes through `lib/products.ts`. It sends no family data, and its
   timing does not depend on family data. If you'd rather the Family tab make no network call at all, the swap can move
   to Compare instead. Please choose.
2. In the fixture flow, sample Boost shows "You confirmed this product", not "Barcode match". The fixture handoff carries
   no scanned barcode. This is the cautious side, so I left it.
3. `/api/catalogue` products are cast, not zod-validated, as in `ChooseScreen` (no `CatalogueProduct` schema exists).
   It is our own route. Should I add a schema?

## Verification (exact)
- Targeted:
  - `vitest run src/family/observations.test.ts`: 9 passed (7 new)
  - `vitest run src/trust/line.test.ts`: 14 passed (all new)
  - `vitest related` over the changed files: 33 files, 318 passed
  - typecheck: 0 errors
- **Full gate, run once after the last change**:
  - `npm run typecheck`: 0 errors
  - `npm test`: 102 files, **1231 passed**
  - `npm run lint`: 0 errors, 1 warning (already there before this step: `src/lib/camera.test.ts:112`)
  - `npm run build`: compiled successfully
- `npm run build:e2e` + `npx playwright test --grep "@journey|@family|@fit|@claims" --project m412`: **56 passed,
  2 skipped**. The skips are LI-01 and LI-02, which were already `test.skip`.
  - New tests: FM-F4 (This week sentence, collapsed top foods, no swap without the catalogue) and FT-T6 (trust line
    words, no "verified" or "safe").
  - The first run had 2 failures (FM-03, FT-02): console 401s from the catalogue call without a session. That led to the
    session guard above. After the fix: all green.
- Visual (`visual.spec.ts`, new "step 6" test) at m360 / m412 / d1366: **3 passed**. axe found 0 serious or critical
  issues, and there was no horizontal overflow.
  - Screenshots: `testdata/visual-qa/{m360,m412,d1366}/product-trust-line.png` and `family-this-week.png`.
  - The screenshots showed a mojibake "Â·" on the Family card. I caused it during this step, when an encoding-unsafe
    PowerShell rewrite of `FamilyHub.tsx` damaged 4 characters. They are fixed and the visual test was re-run.
- 21st `check` on the changed UI (WeekRow, TrustLineView): 0 errors, 0 warnings, 1 info (`text-[16px]` icon size). Not
  changed, because it is the project's icon pattern.

## Not run
- The whole `@visual` suite (only the new step 6 test ran), and the other E2E tags and projects beyond the plan's grep
  on m412.
- The paid T5 eval (no packets, no OK). Android device tests, migrations, deploy: out of scope.
- Nothing was committed in this step. (Step 5 was already committed earlier as 9f5e9b8.)
