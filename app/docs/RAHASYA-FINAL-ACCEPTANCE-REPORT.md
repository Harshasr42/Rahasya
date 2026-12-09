# RAHASYA final acceptance report

Date: 2026-12-09. **Verdict: not production ready.** The agreed features are implemented and pass browser tests.
The Android app has never run on a device, there is no hosted backend, live AI and the real database workflow are
unverified, and a known quota hole is still open.

## 1. Feature checklist

| Feature | State |
|---|---|
| Scan, extract, review and correct (Phase 2) | Implemented; extraction tested with mocks only |
| Trust Engine, comparison, Choose Better, Saved Alternatives (Phase 3) | Implemented; real database not exercised |
| Family Lens, member profile, add / edit member, focus labels | Implemented, tested |
| Portion, Add Food, explicit logging, duplicate guard | Implemented, tested |
| Daily, weekly, monthly tracking | Implemented; daily totals tested against Home and Family |
| Rahasya Connect (review, then official FSSAI portal; never claims submission) | Implemented, reachable |
| Retail Connect (simulated store counter, as agreed in `retail-scope.md`) | Implemented; no POS integration |
| WhatsApp summary from inside the app (`wa.me`; the user sends) | Implemented; no Business API |
| Privacy, export, delete | Implemented; server part tested with a stub |
| English and Kannada | Every key translated; Kannada not reviewed |
| Android app | Debug APK built; **not run on any device** |

## 2. Test results

| Check | Result |
|---|---|
| `tsc --noEmit`, `eslint` | Clean |
| Unit tests | 970 passed, 82 files (see the Phase 4 close-out) |
| Migration dry runs (in-memory Postgres) | 0005: 46/46, 0006: 50/50 |
| `npm run build`, production guard | Passed, 15/15 |
| E2E, three widths, without `@visual` `@live` `@repeat` | 431 passed, 113 skipped, **8 failed** |
| CORS on a local production server | `https://localhost` allowed on preflight and request; another origin gets no headers |
| Static mobile bundle in a browser, outside network blocked | 16 screens load, no page errors |
| Secret scan (repository, mobile bundle, unpacked APK) | Clean |

The 8 failures are the pixel checks that already failed after Phase 3 (Home ×3, Review Label ×2, Review Details ×3);
Home and Review Label measure the same as then. The runs used dummy Supabase values.

## 3. Known limitations

- Family data and food logs live on one device only; no sync. Uninstalling or clearing storage loses them.
- Recent products that were never saved must be opened before they can be logged from Add Food.
- Homemade ingredients are noted, not calculated; nutrition is what the user types.
- The WhatsApp summary uses confirmed values and the consistency check; it does not re-run a source comparison.
- The notification bell does nothing (there are no notifications).
- Android back closes an open sheet or confirmation first (unit tested; not yet tried on a phone).
- The 11 product and avatar images from the export are still missing.
- The web (PWA) version does not precache Tracking and Add Food for offline use.

## 4. Database migration status

| Migration | Status |
|---|---|
| 0001 | In use |
| 0002, 0003, 0004 | No record of being applied; not checked. Sync, server saved products and private share links stay off |
| 0005 | Applied by you and verified (table, RLS, policy, anon denied). **Not reapplied, rollback not run** |
| 0006 | **Not applied.** Needs your approval |

**Saved alternatives on the real project: not verified.** Sign-in needs a human to pass Turnstile. To check, run the
app locally with your real `.env.local`: compare, Save, open Saved, reload, like or "Not relevant", remove. A second
browser profile must see an empty list.

## 5. Security findings

1. **High, open: AI quota can be changed by a signed-in browser** (0001 policy). 0006 fixes it; dry run confirms that
   quota accounting still works, owner-only household creation still works, and the service role is unchanged. The new
   privacy delete never touches `households`. Rollback: `supabase/rollback/0006_rollback.sql`.
2. **Medium, fixed in code, not yet deployed or tested live: the three paid AI routes** (`bill-extract`,
   `bill-summary`, `concern-draft`) used to need no sign-in and had only a per-IP limit. Now `bill-extract` needs a
   signed-in caller, a per-user limit and the daily household quota; the two text routes use the AI only for a
   signed-in caller with quota left and otherwise return the standard template. Anonymous sign-in is itself behind
   Turnstile. Remaining limits: one person can still create several anonymous accounts, each with its own quota
   (same as label reading), so set a spending cap at the AI provider too. The quota only resists tampering once
   0006 is applied.
3. CORS allows only `https://localhost`; authentication is a bearer token, not a cookie.
4. The mobile build passes only `NEXT_PUBLIC_*` values and deletes the output if a server secret appears in it.
5. Android cloud backup is off, so family data is not copied off the phone.
6. An export file holds family details; on Android it is written to the app cache for sharing and removed by
   "Delete all my data".

## 6. Kannada review

All strings are machine-drafted or from the export; **no native speaker has reviewed them.** Review first:
allergen and diet names (`fam.allergen`, `fam.diet`, `intel`), limits and WHO guidance (`fam.help`, `fam.guide`,
`fam.refLabel`, `fam.form`), consent and deletion (`fam.form.consent`, `privacy`), complaint wording (`rahasya`),
shared text (`share`, `card`, `retail.consent*`), and the comparison verdicts (`verdict`).

## 7. Live AI and external integrations

| Integration | Status |
|---|---|
| Vision AI (Gemini or Anthropic) | Not called. Accuracy, schema and model names unproven |
| Open Food Facts | Recorded fixtures only; production base URL must be set on the backend |
| Supabase | Not contacted by tests |
| Turnstile | Stubbed; `localhost` must be added to the widget for Android |
| FSSAI portal, WhatsApp | Links only |

## 8. Android physical-device results

**No phone was connected and no emulator was started, so every check is BLOCKED.** Browser results are not counted
here.

| # | Check | Result | Needs |
|---|---|---|---|
| 1 | Installation and standalone launch | BLOCKED | phone |
| 2 | Camera permission and label photo | BLOCKED | phone |
| 3 | Barcode scanning | BLOCKED | phone (lookup also needs the backend) |
| 4 | Gallery selection | BLOCKED | phone |
| 5 | Vision AI extraction | BLOCKED | phone, backend, approval for a paid call |
| 6 | Review and correction | BLOCKED | phone, backend |
| 7 | Portion calculation | BLOCKED | phone |
| 8 | Family selection | BLOCKED | phone |
| 9 | Food logging and tracking | BLOCKED | phone |
| 10 | Comparison and Saved Alternatives | BLOCKED | phone, backend |
| 11 | English and Kannada switching | BLOCKED | phone |
| 12 | WhatsApp sharing and export share sheet | BLOCKED | phone |
| 13 | Sign-in and session persistence | BLOCKED | phone, backend |
| 14 | Network failure and recovery | BLOCKED | phone, backend |
| 15 | Back button, close and reopen | BLOCKED | phone |

Other BLOCKED checks: saved alternatives on the real project (your sign-in); live AI (approval); release APK and AAB
(backend URL and your upload key).

## 9. APK and AAB

| Artifact | State |
|---|---|
| `app/android/app/build/outputs/apk/debug/app-debug.apk` (7.4 MB) | Built, debug-signed, **no backend URL**: on-device features only |
| Release APK | Not built: no backend URL and no signing key |
| AAB | Not built, same reason |

App id `app.rahasya.nutrition` — change it now if you want another; it is permanent once published.

## 10. Before a production release

1. Apply 0006 (with approval) and close finding 5.2.
2. Deploy the backend; set the environment variables and Turnstile hostnames; rebuild with its URL.
3. One live extraction per label type (paid; needs your approval).
4. Saved-alternatives check on the real project.
5. All 15 phone checks.
6. Native Kannada review.
7. Your upload key, release APK and AAB, a higher `versionCode` per upload.
8. For Play: privacy policy URL, data-safety form, store listing.
