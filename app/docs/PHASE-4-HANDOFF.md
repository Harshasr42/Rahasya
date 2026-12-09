# Phase 4 handoff: app completion and Android

Date: 2026-12-09. Branch `final-build` on top of `7a10359`. **Nothing is committed, pushed, deployed or published. No
migration was applied, no paid AI call was made, and the hosted Supabase project was not used for tests.** Acceptance
status and open items: `RAHASYA-FINAL-ACCEPTANCE-REPORT.md`. Android steps: `ANDROID.md`.

## 1. What was built

| Area | Where |
|---|---|
| Family Lens, Member Profile, Add / Edit Member | `src/app/family/` |
| Add Food (scanned, search, homemade; confirm before logging; duplicate guard) | `src/app/log/`, `src/family/{homemade,store}.ts` |
| Daily, weekly, monthly tracking | `src/app/tracking/`, `src/family/{totals,focus}.ts` |
| WhatsApp summary (English or Kannada, preview) and Rahasya Connect entry points | `src/share/`, `src/components/ProductActions.tsx` |
| Privacy: server and device export and delete | `src/app/api/privacy/`, `src/privacy/`, `more/privacy/` |
| Header profile button → More (Retail Connect, privacy, about) | `src/components/FamilyParts.tsx` |
| Kannada for every English key | `src/messages/` |
| Android (Capacitor 8) | `android/`, `scripts/{build-mobile,gradle,android-icons}.mjs`, `src/lib/{apiUrl,cors,saveFile}.ts`, `src/proxy.ts` |

New dependencies, all for Android: `@capacitor/{core,android,app,share,filesystem}` and `@capacitor/cli` (dev).
Version 8, because version 9 needs Node 24 and Android SDK 37.

## 2. Behaviour changes to know about

- **No age means no age-based reference.** A new profile without an age gets no WHO adult sodium limit. Profiles saved
  before keep their age band. Health thresholds are unchanged.
- An adult, or someone of unknown age, who is not "This is me" still needs the consent tick.
- The same member, food, portion and minute is logged once.
- "Delete all family data" is now **Delete all my data**: device and server. The household row stays (AI quota).
- The profile's old 7-day strip moved to Tracking, as the export draws it.
- Sugar focus follows whichever sugar the member set a limit for.

## 3. Differences from the Stitch export

Measured, not gated (360 / 412 / 1366 px, share of pixels, extra height):

| Screen | Difference | Height |
|---|---|---|
| Family Lens | 13.1 / 42.1 / 0.5 % | +4 / +24 / 0 px |
| Member Profile | 52.8 / 42.0 / 18.4 % | −121 / −133 / −133 px |
| Add Family Member | 42.4 / 32.2 / 14.7 % | +150 / +88 / +104 px |
| Add Food | 45.6 / 45.3 / 16.8 % | +18 / +2 / −20 px |
| Daily Tracking | 50.0 / 42.5 / 15.2 % | −113 / +23 / +43 px |

A few pixels of height shift everything below, so the share overstates the difference. Causes: the export's sample
food log, product checks and insights have more rows than the test data; avatar and product images are missing; added
honesty lines; extra allergens and target fields that already existed; no target bars in the all-members view.
I looked at Family Lens, Member Profile and Add Food side by side; Add Member and Tracking were measured only.

Calculate Portion and Review Details are captured with the new share / report links hidden. Calculate Portion passes
(0.70 / 0.53 / 0.19 %). The icon font was re-subset from Google Fonts (only icon names sent); the older screens
measure exactly as in Phase 3.

## 4. Fixed on the way

- Family Lens and Tracking crashed when left ("This page couldn't load"): newer Chromium returns a Promise from
  `scrollTo`, which React then called as an effect cleanup.
- Missing icons showed as stray letters.

## 5. Next steps, in order

1. Review the diff.
2. Decide on the open AI routes (acceptance report, section 5) and approve migration 0006.
3. Deploy the backend (`ANDROID.md` 1), give the URL, rebuild the APK.
4. Connect the phone and run the 15 checks.
5. Run the saved-alternatives check on the real project (acceptance report, section 4).
6. Kannada review, upload key, release build.

Left alone: the 39 modified `testdata/visual-qa` PNGs, `testdata/stitch-diff` (rewritten by test runs), `.impeccable/`
apart from one added font exception in `app/.impeccable/config.json`.

## 6. Final-prep checks (2026-12-09)

- 0006: code review found the app only SELECTs `households` and INSERTs `owner_id` (`requireCaller`, `src/lib/server.ts`);
  quota counts through security-definer `use_ai_quota()`; the privacy export does not touch `households`. Rollback file
  present. `pglite-0006.mjs` was not re-run (`@electric-sql/pglite` is not installed; no dependency added); the earlier
  50/50 dry-run stands. **Not applied. Waiting for the owner.**
- Deploy checker: passes on a complete dummy env with the production OFF address. The real `.env.local` has no
  `OFF_BASE_URL`, so the staging default would apply: set it in Vercel.
- Mobile build script already leaves out `src/app/api`, `src/proxy.ts` and env files in its temp copy, requires https for
  releases, and scans the output. CORS allows only `https://localhost`; auth is a bearer token. Secret scan: clean.
- Still BLOCKED on the owner: 0006, Vercel URL, spending cap, connected APK, phone tests, signing.

## 7. Migration 0006 applied (owner, 2026-12-09)

Applied by the owner in the Supabase SQL editor. `P0006_check.sql` after: rows 1-5 false, rows 6-8 true, row 9 true
(informational: signed-out role keeps the SELECT privilege, rows are still limited by RLS; unchanged by 0006).
Backend deployed at https://rahasya-delta.vercel.app (home 200, CORS only for https://localhost, paid route without
sign-in gives 401). Connected debug APK built. Still open: spending cap confirmation, phone checks, signing.
