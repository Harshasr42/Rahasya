# Phase 3 handoff: Trust Engine, comparability, product choice

Date: 2026-12-09. Branch `final-build`, committed locally afterwards at the owner's request. **Nothing is pushed or deployed. No migration was applied to any
real database, no paid AI call was made, and no app dependency was added.** Stopped at the Phase 3 gate.

The plan asked for "the 10 requested sections" without listing them; these ten are my choice.

## 1. What was delivered

| Area | State |
|---|---|
| Trust Engine, field verdicts, `/api/products/verify`, "Compare sources" expander | Done, tested with injected and stubbed sources |
| Strict comparability (preparation state, unrelated foods, portions) | Done, tested |
| Saved alternatives and feedback in Supabase | Code and SQL done; **not working until 0005 is applied and tested** |
| Choose Better, Product Comparison, Saved Alternatives | Done |
| Review Label "Label area" badge | Done |
| English and Kannada strings | Done (Kannada is machine-drafted, needs review) |

## 2. Files

New: `src/trust/` (types, fields, engine, engine.server, request, fromScan), `src/saved/` (snapshot, build, client),
`src/products/catalogueSearch.ts`, `src/app/api/products/verify/`, `src/app/api/saved/`,
`src/components/{SourceCompare,ComparisonView,SignInGate}.tsx`, `supabase/{migrations/0005_saved_alternatives.sql,
rollback/0005_rollback.sql,checks/pglite-0005.mjs}`, `tests/e2e/{choose.spec.ts,stitchPhase3.ts}`.

Changed: `nutrition/{comparability,compareTwo,alternatives}.ts`, `products/response.ts`, `lib/off/candidates.ts`,
both alternative and search routes, `AppState`, `ChooseScreen`, `CompareHub`, `saved/page.tsx`, `ReviewDetails`,
`ReviewLabel`, messages, E2E specs, and `public/fonts/material-symbols-outlined.woff2` (see section 8).

Removed (replaced by `ComparisonView`): `CommunityCompare.tsx`, `VersusCard.tsx`, `VerdictPanel.tsx`.

## 3. Trust Engine rules

1. Barcode: existing discovery (catalogue and Open Food Facts in parallel).
2. Catalogue name search whenever a name is known.
3. No usable OFF record: OFF text search. Its hits are candidates only; confirming one fetches the full record by code.
4. Only exact-barcode or user-confirmed records are compared. A code that did not come from the user's own pack is
   never "exact". Another variant, pack, market or barcode is listed as "not used" with the reason.
5. A confirmed record that fails to load, is another brand or has no nutrition shows "Insufficient data".
6. Field states: agrees, conflicts, single source, missing, possibly outdated (over 180 days since the source's own
   change date), needs your verification. No merging, no confidence score, no "official" source.

## 4. Comparability and identity

- Dry mix against ready-to-eat is not compared. Preparation is only decided from category words or the product name;
  unknown stays unknown.
- **Behaviour change:** unrelated *or unclassifiable* categories are no longer compared. In the A/B picker, two
  photographed or typed products with no category now show the reason instead of a table.
- Alternatives reject unrelated and preparation-mismatched records, add added-sugar and fibre goals, and ask for the
  product to be confirmed when name or brand is missing and there is no barcode.
- Fixed on the way: extra fibre would have been reported as a trade-off.

## 5. Screens

- **Choose Better:** goal chips the data supports, portion from Calculate Portion, source and coverage badges,
  trade-off labels, reasons records were left out, retry and sign-in states. Open Food Facts products keep the
  "What this is based on" panel and "Why this?".
- **Product Comparison (`/compare`):** the chosen or saved snapshot; with none, the A/B picker feeds the same view.
- **Saved (`/saved`):** search, filters, view, remove; loading, signed-out, error, not-set-up and empty states.
  Starred, history, shared links and shopping list appear below only when non-empty.

## 6. Saved alternatives: apply, verify, roll back

Anonymous sign-in belongs to one browser: **no cross-device sync**, clearing site data loses access, and the optional
30-day anonymous cleanup job in 0001 (commented out) would delete these rows.

Apply (only after you approve): Supabase dashboard, SQL editor, run `supabase/migrations/0005_saved_alternatives.sql`.
It needs only 0001 and is safe to re-run.

Verify:

```sql
select relrowsecurity from pg_class where oid = 'public.saved_alternatives'::regclass;        -- true
select policyname, roles from pg_policies where tablename = 'saved_alternatives';             -- own_saved_alternatives
select has_table_privilege('anon', 'public.saved_alternatives', 'select');                    -- false
```

Then in the app: compare, Save, open Saved, View comparison, like, remove. In a second browser profile the list must
be empty. Until then the app says "Saving is not set up yet, so nothing was saved."

Roll back: run `supabase/rollback/0005_rollback.sql`. **This deletes all saved alternatives and feedback.**

## 7. Gate results

| Check | Result |
|---|---|
| `tsc --noEmit`, `eslint` | Clean |
| Unit tests | 934 passed, 75 files |
| 0005 dry run (in-memory Postgres), on 0001 alone and on 0001 to 0004 | 46 of 46 |
| `npm run build`, `@prodguard` (`PROD_GUARD=1`) | Passed, 5 of 5 |
| `npm run build:e2e`, E2E without `@visual`, `@live`, `@repeat` | 375 passed, 73 skipped, 8 failed |
| Secret scan of the diff and new files | Nothing found |

The 8 failures are the `@stitch` pixel checks that already failed after Phase 2: Home (12.31 / 9.02 / 3.42 %) and
Review Details (14.72 / 13.45 / 5.93 %) are identical; Review Label went from 3.00 / 3.09 % to 2.76 / 2.86 %.
Review Details is captured with the new expander hidden. `testdata/stitch-ref` was only read.

New screens, measured and not gated (360 / 412 / 1366 px):

| Screen | Difference | Extra height | Main cause |
|---|---|---|---|
| Choose Better | 37.70 / 36.39 / 19.56 % | +178 / +166 / +140 px | Category picker, coverage and trade-off labels |
| Product Comparison | 29.38 / 32.22 / 18.37 % | +106 / +122 / +106 px | Honest limitation lines, shopping-list link |
| Saved | 38.76 / 51.57 / 33.04 % | +447 / +429 / +377 px | History and the browser-only note below |

The share is high mostly because added height shifts everything below it.

## 8. Differences from the plan or the export

- **Icon font regenerated** from Google Fonts. The self-hosted subset lacked several icons (some already used on
  Review Details). Only icon names were sent.
- "Save to shopping list" kept as a text link under Save for catalogue alternatives, so the list can still be filled.
- Catalogue products still have no Choose Better entry (as before): there is no alternatives path for them.
- One privacy line added on About (English only) about server-kept saved items.
- Three existing E2E expectations updated: Boost against a chocolate bar is now refused; "Starred" hides when empty.

## 9. Not verified, and limits

- The real database, `/api/saved` against it, live Open Food Facts behaviour, live Vision AI and a physical phone.
- No official or regulatory product source exists; the real catalogue may be empty.
- OFF text search gives no nutrition or country and may find nothing for Kannada.
- "Compare sources" is hidden for sample data and is not on Calculate Portion.

## 10. Phase 4 requirements

1. Apply 0005 (and decide on 0004) with approval, then run the section 6 checks on the real project.
2. Include saved alternatives and feedback in privacy **export and delete**; today "Delete all family data" only
   clears the device. Needs a list-all and delete-all path for `saved_alternatives`.
3. Update the privacy screen text, in both languages, to say what is on the server.
4. Decide retention before enabling the anonymous cleanup job.
5. Human review of the new Kannada strings.
6. Decide whether unclassified photo products may be given a category by the user so they can be compared.

## Addendum: corrections after review (2026-12-09)

- Double-tap save: one request at a time in the app, and `/api/saved` treats a lost insert race as success.
- Snapshots over 32 KB (counted as the database counts them) are refused with their own message, in the app and
  with HTTP 413 from the API. 0005 is unchanged.
- Choose Better and Product Comparison show the Scan tab as current.
- **0005 preflight:** run `supabase/checks/P0005_precheck.sql` (read-only); every `ok` must be true.
- **Proposed, not applied:** `supabase/migrations/0006_households_quota_protect.sql` (rollback and
  `supabase/checks/pglite-0006.mjs` beside it). It closes an existing 0001 hole that lets a signed-in browser change
  its own AI quota.
- `.env.local` holds the hosted project's address and service key. `next build` itself runs the two search routes'
  rate limiter, so a build, like `next start`, tries to reach the project. Override
  `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY` and `SUPABASE_SERVICE_ROLE_KEY` with dummy values
  before test runs that must not reach it.
