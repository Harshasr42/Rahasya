# Navigation ease — plan (owner-approved 2026-12-13)

## Status (update at the end of every step)
- Plan APPROVED by owner 2026-12-13, with all 4 decisions below answered "yes" (as recommended).
- N0 measure: not started (next).
- N1–N4: not started.

## Goal
Any main task finishes in **≤ 3 taps from where the user starts**, with no dead ends and a back button that always goes
to the obvious place. This is the Trust-Family plan's own "≤ 3 taps from Scan" promise, which was never measured.

## Guiding rule
Measure first, change second. Every change must remove a tap, a wrong turn or a dead end that the measurement found.
No redesign for its own sake. A tap that protects the user (confirming AI-read values, spending AI quota, consent) is
never removed just to hit a number. Where that applies, the plan says so and asks the owner.

## Scope lock
- **In:** the order of screens, default choices, where buttons lead, back behaviour, empty and error states that lead
  nowhere.
- **Out:**
  - new tabs or routes (the 5 tabs stay)
  - removing working features (rule 15: owner approval per item)
  - visual restyling
  - Kannada beyond parity keys (flagged for review)
  - Phase B analytics, retail, go-live

## Where things stand (read from the code; N0 measures them for real)
| # | Journey | Likely path today | Est. taps |
|---|---|---|---|
| J1 | Barcode → result | Scan tab → barcode mode → "Scan barcode" → /barcode → "Start camera" → point | ~4 |
| J2 | Photo → result | Scan tab → Take photo → shutter → Extract → Confirm → "Open Portion Calculator" | ~6 |
| J3 | Unknown barcode → result | J1 → recovery → Photograph label → J2 | ~9 |
| J4 | Search by name → result | Home tile / barcode screen → Search → type → pick | ~3 |
| J5 | Product → add to a member's today | result → pick member → Add to Food Log | 2 |
| J6 | Is this OK for my child? | result → read "Who is this for?" (top of page) | 0 ✓ |
| J7 | This week / one swap | Family tab → "Top foods and more" | 2 ✓ |
| J8 | Reopen a saved / recent product | Saved tab → item | 2 ✓ |
| J9 | Compare / better choice | result → Choose Better / Compare | 1–2 |

The suspects are J1, J2 and J3. In J1 the camera does not start by itself. In J2 every step is a separate tap. J3 makes
the user do J1's taps again before J2.

## Steps

### N0 — Measure (no app change)
- `tests/e2e/taps.spec.ts` (`@taps`):
  - a helper counts every user tap or click from the start screen to the result marker (`/product` with a product name,
    etc.)
  - each journey J1–J9 runs in sample mode with the existing stubs
  - system dialogs (file picker, camera shutter) count as 1 tap
- Output: `docs/NAVIGATION-BASELINE.md`, a table of journey, taps, screens visited, and whether back works at every
  screen.
- Dead-end crawl: open every route in normal, empty, error and offline states and assert each has ≥ 1 next action and a
  working back or tab. The list of routes comes from `src/app/**/page.tsx`.
- **Stop:** show the baseline and agree the targets before any change.

### N1 — Shorten the barcode path (J1, J3)
- Remember the last Scan mode: someone who scans barcodes gets barcode mode by default.
- On /barcode, start the camera by itself **only if camera permission was already granted** (Permissions API). Never
  prompt without a tap. The first visit still has one tap, by design.
- Recovery (J3): "Photograph the label" opens the camera straight away (the code is already passed in `?barcode=`), not
  the Scan home.
- Target: J1 ≤ 2 taps after the first use. J3 ≤ 5.

### N2 — Shorten the photo path (J2)
- After **Confirm**, go straight to the result (`/product`) instead of showing an "Open Portion Calculator" step. The
  Review screen stays one Back away.
- **Approved:** start extraction by itself once the photo passes the existing quality check (`checkUpload`), **only
  for table-only scans**. It is the same single AI call the user would trigger anyway. Keep the Extract tap when they
  add ingredients or front photos.
- **Kept on purpose:** Confirm. The guiding rule of the trust plan is that the user checks AI-read values, so it is
  never skipped.
- Target: J2 ≤ 4 taps (≤ 3 with auto-extract).

### N3 — Back and orientation
- One rule for the header back button on every screen: go to the logical parent (result → where the product came from
  → Scan), never to a stale screen in the history or outside the app.
- Keep the "checking for" member when moving between Product, Family and Tracking (already partly done with
  `?member=`). Make it the same everywhere.
- Each screen header says where you are. The active tab is correct for every route (`activeTab` covers this already;
  add a unit test per route).

### N4 — Dead ends found in N0
- Fix each dead end N0 lists, by the screen rule "one result → one sentence → one next action". The list is not known
  yet; this step is sized after N0.

## Rules for every UI step
Same as the Trust-Family plan:
- existing design tokens only
- tap targets ≥ 44 px, keyboard reachable
- screenshots 360/412/1366 in testdata/visual-qa/
- axe: 0 serious/critical
- no horizontal overflow
- extend visual.spec.ts
- 21st `check` on changed components

## Definition of done
- `@taps` passes with every journey at or under its agreed target. The numbers are written into the test, so a later
  change that adds a tap fails CI.
- The dead-end crawl finds 0.
- Back goes to the logical parent on every screen.
- No feature removed without approval. No AI call is added or moved without approval.

## Verification
- Per step: targeted vitest plus `npm run typecheck`, and `npx playwright test --grep @taps --project m412`.
- After N4: the full gate once, then `npm run build:e2e` + `npx playwright test --grep "@journey|@family|@fit|@claims|@taps" --project m412`.
- Each step ends with `docs/NAV-STEP-N-REPORT.md`. Nothing is committed or pushed without owner approval.

## Owner decisions (answered 2026-12-13)
1. Auto-start the barcode camera when permission is already given: **yes**.
2. Auto-extract after a good photo: **yes, table-only scans only**. Keep the tap when ingredients or front photos are
   added.
3. Skip the "Open Portion Calculator" step after Confirm: **yes**. Review stays one Back away.
4. Plan approved; order N0 first, then a stop to agree the targets: **yes**.
