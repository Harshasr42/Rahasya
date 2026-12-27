# Shared catalogue (Phase A of the R→A→B plan): handoff

Status: built, uncommitted, awaiting owner review (2026-12-09). **Migration 0007 is NOT applied anywhere.**
Not to be confused with `PHASE-A-REPORT.md`, which belongs to an earlier plan.

## What it does

| Part | Code |
|---|---|
| Migration (A1) | `supabase/migrations/0007_shared_catalogue.sql`, rollback `supabase/rollback/0007_rollback.sql`, staging check `supabase/checks/P0007_check.sql`, PGlite dry run `supabase/checks/pglite-0007.mjs` |
| Consensus (A3) | `src/catalogue/consensus.ts` (pure), written by `src/catalogue/server.ts` through `publish_consensus()` |
| Contribute (A2) | `POST /api/catalogue/contribute`, rules in `src/catalogue/contribution.ts`, sent by the unticked checkbox on the scan confirm step (`src/catalogue/fromScan.ts`, `ReviewDetails.tsx`) |
| Lookup order (A2) | `src/products/productDiscovery.ts` runs in stages: stage 1 is the curated catalogue plus community records (`src/products/sources/community.ts`); stage 2 is Open Food Facts, which is skipped when stage 1 gives an exact curated or community-agreed match with nutrition |
| OFF cache (A2) | 60-day TTL; when a refresh fails the stale record is served with its fetched date (`src/lib/off/lookup.ts`, `index.ts`) |
| Admin (A2) | `POST/DELETE /api/admin/session`, `GET/POST /api/admin/catalogue`, `/admin` (web only: `/admin` is in `LEFT_OUT` in `scripts/build-mobile.mjs`) |
| Privacy (A2) | `/api/privacy`: export adds `contributor` and `contributions` (`my_contributions()`); delete calls `delete_my_contributions()` |
| Search learning (A4) | `POST /api/search/pick` → `record_pick()`; tie-break in `/api/products/search` (`src/products/searchPicks.ts`) |
| Labels (A5) | `product.source.*`, `evidence.community_*`, `share.*`, `about.off*` (en + kn) |
| Licence (A6) | `docs/open-food-facts.md`, section "Licence (ODbL)" |

## Before production: steps that need your OK

1. **Staging only.** Apply `0007_shared_catalogue.sql` on a staging Supabase project (needs 0001–0006 applied there).
2. Run `supabase/checks/P0007_check.sql`. Every row must show `ok = true` (29 rows).
3. Run the role script as **anon**, **two signed-in users** and the **service role**. The steps are the same as `pglite-0007.mjs`, run against staging:
   - each user can insert contributions only as themselves;
   - public reads never expose `contributor_id`, and `select *` is refused;
   - `version_evidence`, `catalogue_version_status` and `search_picks` can't be read by users;
   - `catalogue_versions` refuses UPDATE, DELETE and TRUNCATE for every role;
   - privacy delete removes the user's contributions, their evidence rows and the contributor row, while published versions stay;
   - `record_pick` can be called only by the service role, and old rows are pruned;
   - the rollback applies, and 0007 re-applies after it.
4. Production stays your step.

PGlite dry run (2026-12-09): **50/50 passed** on 0001→0006 + 0007. That run includes executing `P0007_check.sql` and the rollback. PGlite is not Supabase, so the staging run is still required.

## Environment

| Variable | Where | Notes |
|---|---|---|
| `ADMIN_TOKEN` | hosted server only | At least 16 characters, random. Never in `NEXT_PUBLIC_*`, never in the APK. The mobile build strips any `ADMIN*` variable from its environment. |
| `SUPABASE_SERVICE_ROLE_KEY` | hosted server (existing) | Used for consensus, admin, search picks and the OFF cache. |

## Behaviour to know

- **Only one person has shared values:** B sees "Shared by one RAHASYA user · not checked". Open Food Facts is still asked, because a single entry never settles a scan.
- **When a value is published:** a nutrient is published only when at least 2 people read the identical printed value, and those who agree outnumber those who clash by 2 (2–0 and 3–1 publish, 2–1 does not). Changed from 3 people on 2026-12-27.
  - The published value is that exact printed value.
  - Eligible means accounts at least 3 days old, one entry each.
  - Close but not identical values publish nothing until someone repeats a value exactly or an admin picks one of the submitted values.
- **Label text (0009):** ingredients and allergen statements are published word for word when two people's readings match and name the same allergens. A published list is withdrawn when somebody later reads another allergen.
- **Conflicts:** any large difference marks those entries as conflict. They are kept, and the product shows "Values shared by users differ · check your packet" with no values.
- **Withdrawn support:** a version whose supporting entries were withdrawn shows up in `/admin`; it is never removed silently. Its decision goes to `version_reviews`.
- **Market:** sharing sends `INDIA` only when the label has an FSSAI licence; otherwise `UNKNOWN`. Entries with different markets never agree.

## Open items

- The staging run above.
- The licence questions in `docs/open-food-facts.md` need a qualified reviewer.
- The Kannada strings need a native speaker's review.
- Label wording is now "matched by 2 or more people".
- Not built: a community-agreed label showing on name search (community records are found by barcode). Name search stays catalogue-only, as before.
