# RAHASYA — Requirement traceability

**Status values.**
- **Planned:** not written yet.
- **Implemented:** the code exists, but its specified test hasn't passed or can't run yet. The reason is given in the row.
- **Tested:** the specified test ran and passed. The run is recorded in the results log below.

Spec references point to `../planning/label-padho-master-blueprint/`. Those docs use the previous working name, "Label Padho".

"Tested (fixture E2E)" means the step was checked in a real browser against the production build, on a Pixel-class mobile viewport, in fixture mode. It is **not** the G3 real-phone run (TC-E2E-01). The team has to do that one.

## 1. Nutrition, provenance, calculation (docs 03, 07 §3)

| Req | Spec | Implementation | Test | Status |
|---|---|---|---|---|
| Shared types | 03 §3, §5.1; T-02 | `src/types/nutrition.ts`, `src/types/catalogue.ts` | `npm run typecheck` | Tested |
| 4 bases, formula F1, dimension-safe blocking | 03 §5.2 | `src/nutrition/engine.ts` `calculate()` | TC-CALC-01..14, 22 | Tested |
| Decimal maths; unrounded value kept | 03 §5 | `engine.ts`, `provenance.ts` | TC-CALC-05/14, TC-PROV-01 | Tested |
| Refusals (basis, units, unconfirmed, unreadable, serving/pack size) | 03 §5.5, §4 E | `engine.ts` `isCalculable()` | TC-CALC-03/04/06/09/12/19/20, TC-IQ-10 (logic) | Tested |
| Pieces only when declared or measured | 03 §5.1 | `engine.ts` `piecesAllowed()`, `nutrition/portion.ts` | TC-FL-02 (`portion.test.ts`, `engine.test.ts`) | Tested |
| Energy kcal↔kJ conversion only, tagged "converted" | 03 §5.3 | `engine.ts` `convertEnergy()`, `provenance.ts` | TC-CALC-16/17, guard | Tested |
| `formatNutrient()` R1 | 03 §5.4 | `src/nutrition/format.ts` | TC-CALC-15 | Tested |
| Missing → null + reason, never 0; true 0 = "0 g" | 03 §5.4, §7 | `format.ts`, `provenance.ts` | TC-CALC-18, guard | Tested |
| % only against a user target with unit + time basis | 03 §5.6, §9 | `percentOfTarget()`, `familyLens.ts`, `data/references.ts` | TC-FL-03 | Tested |
| Formula ID, version and inputs on every derived value | 03 §7 | `provenance.ts`, `familyLens.ts` | TC-PROV-01, `familyLens.test.ts` | Tested |
| A correction keeps the original; source `user_correction` | 03 §3 | `applyCorrection()`; PATCH route stores `original_*` | TC-PROV-02, TC-CALC-21 | Tested (logic); route Implemented (needs DB) |
| Never auto-confirm | 03 §4 E | `confirmRecord()`, `mapExtraction()`, confirm route | `extraction.test.ts`, `provenance.test.ts`; fixture E2E | Tested |
| Property tests | 07 §3.2 | — | `engine.test.ts` | Tested. Linearity is exact for terminating decimals; repeating ones (÷30) are checked to 1e-18 relative, which is decimal.js's 20-digit precision |
| Guard tests (sodium≠salt, total≠added sugars, missing≠0, no macro energy) | 07 §3.3 | — | `engine.test.ts` | Tested |
| Family Lens: independent per-person amounts | 02 §3; TC-FL-01 | `nutrition/familyLens.ts` | `familyLens.test.ts`; fixture E2E (7.4 / 3.7 / 11.0 g) | Tested |
| "How was this calculated?" on every calculated row | 02 §3; TC-PROV-03 | `components/LensRowView.tsx` | Fixture E2E (all 5 items) | Tested (fixture E2E) |
| Printed vs calculated values visibly different | 02 §1 | `NutrientRow` "printed" tag, `LensRowView` "calculated" tag | Fixture E2E | Tested (fixture E2E) |
| Reference registry, with no DGI/IFCT values | 03 §9; T-44 | `src/data/references.ts` | TC-FL-03 | Tested |
| Calculation audit sheet | 07 §3.6; T-39 | Team, by hand | TC-CALC-AUDIT | Planned (needs the real catalogue) |

## 2. Image and AI extraction (docs 03 §4, 05 §6, 06)

| Req | Spec | Implementation | Test | Status |
|---|---|---|---|---|
| Client quality gate QUALITY_V1 (blur, dark, glare, resolution) | 03 §4; T-14 | `src/lib/quality.ts`, `lib/camera.ts` | `quality.test.ts` (synthetic) | Implemented. TC-IQ-01..05 need the holdout photos, and the thresholds are untuned starting values |
| Resize to ≤1568 px + EXIF strip (re-encode to JPEG) | T-13 | `lib/camera.ts` `prepareImage()` | `quality.test.ts` (`fitWithin`) | Implemented (needs a device test on Android Chrome / iOS Safari) |
| Exact retake message + specific hint | 02 §2 | `ScanScreen.tsx`, `messages/en.json` | Fixture E2E (unreadable) | Tested (fixture E2E) |
| LLM gate: unreadable/no table → retake with no values | 03 §4; TC-IQ-06 | `nutrition/extraction.ts` `mapExtraction()`; extract route | `extraction.test.ts` | Tested (logic); live run needs the API key |
| Partial read: legible kept, others Not readable | TC-IQ-07 | `mapExtraction()`, `NutrientRow` | `extraction.test.ts`; fixture E2E (partial) | Tested |
| Repeated failure → retake / upload / manual (source `user_entry`) | 02 §2; TC-IQ-09 | `ScanScreen`, `ManualEntry`, `POST /api/scans` | Fixture E2E | Tested (fixture E2E); route Implemented |
| Claude tool extraction (strict tool, `image_quality` first), Zod-parsed | T-10/T-11 | `lib/claude.ts`, `contracts/index.ts` | TC-EX-01 (schema) | Implemented. The live TC-EX-01 needs `ANTHROPIC_API_KEY` |
| Validation rules (units, basis, negative, sub-components, totals, column conflict) | 03 §6; T-12 | `nutrition/validate.ts` | TC-EX-02..04 | Tested |
| Column choice when per-serving and per-100 g disagree | TC-EX-04 | `pickColumn()`, `/api/scans/:id/column` | `extraction.test.ts` | Tested (logic); route Implemented |
| Magic bytes, ≤5 MB, dimensions ≤8000 px | 06 §2; T-18 | `lib/upload.ts`, extract route | TC-SEC-08..10 (unit) | Tested (unit); HTTP-level run needs the deployment |
| 15 s timeout, retry, fallback | 05 §9 | `lib/claude.ts` (timeout 15 s, `maxRetries: 0`; UI Retry; manual after 2 failures) | — | Implemented. Server-side `fallbacks: "default"` is enabled for model refusals |
| Atomic quota, persistent rate limits, idempotency | 05 §3, §5 | `use_ai_quota`, `fn_hit`, `fn_hit_ip`, `extract_idempotency` | TC-SEC-11/12 | Implemented (needs Supabase) |
| No image bytes, OCR text or names in logs | 05 §10 | extract route log line (household prefix, ok, ms only) | Code review | Implemented |
| Prompt-injection label text treated as data | 06 §2; TC-SEC-16 | System prompt, schema, validation, confirmation | `extraction.test.ts` | Tested (logic); live photo test needs the key |
| Photo notice | 02 §2, 06 §5 | `ScanScreen`, home page | Fixture E2E | Tested (fixture E2E) |

## 3. Screens (doc 02)

| Req | Spec | Implementation | Test | Status |
|---|---|---|---|---|
| `/scan`: rows, chips, inline correction, Confirm all (blocked by Needs review), Continue | 02 §2 | `app/scan/ScanScreen.tsx`, `components/NutrientRow.tsx` | Fixture E2E | Tested (fixture E2E) |
| `/family`: always-on banner, steppers, absolute amounts, % own target, expanders | 02 §3 | `app/family/FamilyScreen.tsx` | Fixture E2E | Tested (fixture E2E) |
| Profiles & consent sheet; illustrative personas; device notice | 02 §3, 06 §4 | `components/ProfilesSheet.tsx`, `components/family.ts` | Fixture E2E (wrong name refused; own name accepted) | Tested (fixture E2E); live needs DB |
| Trust panel (items 1–6, FSSAI lines, no-FSSAI-database sentence) | 03 §8; TC-TRUST-01/02 | `components/TrustPanel.tsx` | Fixture E2E; TC-COPY-01 | Tested |
| `/choose`: comparable portion, advantage + trade-offs, evidence + date, allergens, save + toast | 02 §4, 04 §6 | `app/choose/ChooseScreen.tsx` | Fixture E2E (4.2 vs 7.4 g; sodium trade-off 123 vs 88 mg) | Tested (fixture E2E) |
| No-eligible-alternative message | 04 §4; TC-ALT-08 | `ChooseScreen` | Unit + fixture E2E | Tested |
| Shopping list add, persist, remove | TC-LIST-01/02 | `ChooseScreen`, `/api/list` | Fixture E2E | Tested (fixture E2E); route Implemented |
| All UI wording in `messages/en.json` | user req | `src/messages/en.json`, `lib/i18n.ts` | TC-COPY-01 scans messages + `.tsx` | Tested |
| Fixture badge "Sample — not live" on every derived screen | 02 §7; TC-E2E-03 | `Header`, Trust panel, alternative card | Fixture E2E | Tested (fixture E2E) |
| Accessibility basics (44 px targets, text chips, aria-expanded, role=alert) | 02 §8 | `components/ui.tsx` | TC-UX-A11Y | Implemented (needs a real-phone check) |
| Minimal Kannada UI (7 strings) | 02 §6; T-27 | `messages/kn.json` (empty) + fallback | TC-I18N-01 | Planned. **Blocked:** no native-speaker-reviewed strings; we won't draft unreviewed Kannada |

## 4. Database and security (docs 05 §3, 06)

| Req | Spec | Implementation | Test | Status |
|---|---|---|---|---|
| Schema + RLS on every table | 05 §3; T-16 | `supabase/migrations/0001_init.sql` | TC-SEC-01/02/03/14 | Implemented. **Blocked:** needs a Supabase project to apply and run against |
| Server-side ownership (household from `auth.uid()`, never from the body) | 06 §2 | `lib/server.ts` `requireCaller()`; every route | TC-SEC-04 | Implemented |
| Adult self-consent via `set_consent()`, revocable, server-enforced in `/api/calc` | 06 §4 | migration, `/api/consents`, `/api/calc` | TC-CON-01..03, 05 | Implemented (fixture logic Tested in E2E) |
| Turnstile server verification (single-use) + anon sign-in CAPTCHA | 06 §3; T-17 | `lib/turnstile.ts`, `components/Turnstile.tsx`, `lib/browser.ts` | TC-SEC-05..07 | Implemented. **Blocked:** Turnstile keys |
| CSRF: bearer header + Origin check | 06 §2; TC-SEC-18 | `lib/server.ts` | TC-SEC-18 | Implemented |
| `Cache-Control: no-store` on API responses | 05 §5; TC-SEC-15 | `lib/server.ts` `json()` | TC-SEC-15 | Implemented |
| Secrets server-only, never in Git or the client | 06 §2 | `.env*` gitignored; `server-only` imports | TC-SEC-13: grep `.next/static` → 0 hits | Tested |
| XSS: React escaping, no `dangerouslySetInnerHTML` | TC-SEC-17 | All components | Code review | Implemented |
| Anon cleanup after 30 days | 05 §3 | Commented cron in the migration | §5.2 | Planned (P1) |

## 5. Catalogue and alternatives (doc 04)

| Req | Spec | Implementation | Test | Status |
|---|---|---|---|---|
| Two independent sheets → diff → zero mismatches → seed | 04 §2 | `src/catalogue/sheets.ts`, `scripts/seed-catalogue.ts`, `catalogue/` | TC-ALT-01 | Tested (logic). **Blocked:** real sheets |
| DB only accepts evidence ≥ double-transcribed | 04 §4 E8 | `catalogue_products.evidence_status` check constraint | — | Implemented |
| Eligibility E1–E11, comparable portion, trade-offs, ranking | 04 §3–§4 | `nutrition/alternatives.ts`, `/api/alternatives` | TC-ALT-02..10 | Tested (logic) |
| Samples never mixed with real records | 04 §1 | `alternatives.ts` (`sample_mix`) | `alternatives.test.ts` | Tested |
| Manufacturer corroboration upgrade | 04 §2; T-58 | — | TC-ALT-06 (no upgrade on conflict) | Planned (P1). Conflicts are listed and the status stays as it is |

## 6. Rahasya Connect (docs 04 §8, 02 §5)

| Req | Spec | Implementation | Test | Status |
|---|---|---|---|---|
| P0 minimum: official link + disclaimer | T-34; TC-RC-07 | `components/ConcernLink.tsx` | Unit + fixture E2E | Tested |
| Preference vs concern gate | TC-RC-01 | `components/RahasyaConnect.tsx` | Fixture E2E | Tested (fixture E2E) |
| Categories (with the "may differ" note), neutral explanation, checklist | 04 §8 | same | Fixture E2E; TC-RC-02, 10 | Tested |
| Summary from confirmed fields only; "not available"; no profile data; never stored | TC-RC-03/04/05 | `nutrition/rahasya.ts` | `rahasya.test.ts`; fixture E2E | Tested |
| Landing, FBO-routing and attach-on-portal text before the link | TC-RC-06 | `RahasyaConnect` | Fixture E2E | Tested (fixture E2E) |
| Cancel on every step; strongest state "Portal opened"; no submitted/resolved state | TC-RC-08/09 | `RahasyaConnect`, `RAHASYA_STEPS` | Unit + fixture E2E | Tested |

## 7. Delivery

| Req | Spec | Status |
|---|---|---|
| README disclosure (incl. Claude Code) | T-40; TC-OPS-02 | Tested (present in `README.md`) |
| First commit after T0 | TC-OPS-01 | First commit `90e10aa`, made after T0 as the user confirmed. Organizer timestamp not checked |
| Deployed HTTPS URL on a phone | TC-OPS-01 | Planned. **Blocked:** GitHub remote + Vercel |
| G3 real-phone checklist ×3 by a non-builder | 12 §1; TC-E2E-01 | Planned. Needs the team, the keys and a deployment |
| Performance p90 < 15 s | TC-PERF-01 | Planned. Needs the key + deployment |
| Exploratory accuracy run | TC-ACC-01 | Planned. Needs the key + holdout set |
| Usability sessions | TC-UX-* | Planned (team) |

## 8. Master plan v2: five phases (spec: the approved master plan; OFF facts: `docs/open-food-facts.md`)

This section supersedes nothing above. Every earlier row and feature is preserved.

### Phase 1: Trust and data foundation (2026-12-05)

| Req | Implementation | Test | Status |
|---|---|---|---|
| New source `open_food_facts`, state `external_record`, evidence `external_community` (rank 0, never "verified") | `types/nutrition.ts`, `labels.ts`, `ui.tsx`, `en.json` | `freshness.test.ts`, `mapper.test.ts` | Tested |
| External values calculable only as labelled OFF external records; any other source with that state is refused | `engine.ts` `isCalculable()` | `freshness.test.ts` | Tested |
| Confirming an external value against the packet keeps `source: open_food_facts` | `provenance.ts` `confirmRecord()` | `freshness.test.ts` | Tested |
| ProductInfo provenance fields (`dataSource`, `barcode`, `sourceRef`, `retrievedAt`, `sourceLastModified`, `category`, `categoryTags`), optional and backward compatible | `contracts/index.ts` | typecheck; existing tests | Tested |
| Freshness: fresh / stale / not_checked; never a fresh date without a real check | `nutrition/freshness.ts` | `freshness.test.ts` | Tested |
| OFF client: required User-Agent, no request without a contact, staging basic auth only on `.net` | `lib/off/client.ts` | `client.test.ts` | Tested |
| HTTP 429 → `rate_limited`, 503 → `service_unavailable` (separate messages, no retry); bounded retries with backoff on timeout/5xx; unparseable → `unavailable` | `client.ts`, `en.json` `lookup.*` | `client.test.ts` | Tested |
| Shared-IP throttle: 12 product reads and 8 searches per minute app-wide (documented 15/10), in-process plus `fn_hit_ip`, fails closed | `client.ts` `memoryBudget`, `lib/off/index.ts` | `client.test.ts` (memory budget) | Tested (memory layer); shared DB layer Implemented (needs a live call path) |
| Request deduplication; TTL LRU; failures never cached; cached record keeps its original `retrievedAt` | `client.ts`, `lookup.ts`, `index.ts` | `client.test.ts`, `lookup.test.ts` | Tested (logic); DB cache Implemented (needs migration 0003) |
| v3.6 product read with explicit `fields` | `lookup.ts` | `lookup.test.ts` | Tested (with real fixture) |
| Strict mapper pinned to the observed v3.6 schema 1004 `nutrition.input_sets`; other schemas rejected; packaging/as-sold only; exact `value_string`; unit checks; sodium and salt separate; missing values null, never 0; ambiguous serving size not used | `lib/off/mapper.ts` | `mapper.test.ts` (real fixture plus 10 edge cases) | Tested |
| v2 search candidate mapping (per 100 g/ml only, pack size required, mass/volume agreement) | `mapper.ts` `mapSearchProduct` | `mapper.test.ts` (real fixture) | Tested (mapping); retrieval and UI are Phase 3 |
| Remote nutrient filters (`sugars_100g<20`, `sugars_100g_lt_20`) | — | Real staging capture: both **ignored** (count 350 unchanged) | Not used. Local filtering per the approved fallback (Phase 3) |
| Alternatives: goal direction (protein = higher), `availableGoals`, exact basis dimension, `unit_mismatch`, exact category, curated before community groups | `nutrition/alternatives.ts` | `alternatives.test.ts` (8 regressions + `availableGoals`) | Tested (logic). The feature isn't Tested until a real comparison is demonstrated (Phase 3) |
| Portion chips from label data only (serving, pack, half pack (estimate), piece, custom) | `nutrition/portion.ts` | `portion.test.ts` | Tested (logic); UI is Phase 2 |
| Migrations 0002 + 0003, hardened (atomic; table locked ACCESS EXCLUSIVE before inspecting CHECKs; replace only exact known allowlists; abort with a diagnostic on unexpected or multi-column CHECKs; never narrow; row-count assertion; `own_log` owner-only in USING and WITH CHECK; explicit grants and revokes) + guarded rollback + read-only P1/P2 | `supabase/migrations/0002_*.sql`, `0003_*.sql`, `supabase/rollback/0002_0003_rollback.sql`, `supabase/checks/P1_precheck.sql`, `P2_postcheck.sql` | `tests/migrations.test.ts` (static, 14); `supabase/checks/pglite-dryrun.mjs` on in-memory Postgres 17.5: **43/43** (see results log) | Tested (dry run on PGlite). **Not run on Supabase: the owner runs them** |
| Real staging fixtures | `scripts/off-capture.mjs`, `src/lib/__fixtures__/off-*.json` (contact redacted) | Captured on 2026-12-05 | Tested |

### Later phases (status at the end of Phase 1)

| Phase | Scope | Status |
|---|---|---|
| 2 | Low-friction product experience | **Done: see Phase 2 table below** |
| 3 | Alternative Finder UI and OFF candidates (category + India tag, local ranking, coverage `totalMatchingRecords/fetched/evaluated/eligible`), Family Lens integration, Sarvam adapter | Planned |
| 4 | Real catalogue (double transcription), three real-product tests, E2E, security regressions, usability | Planned |
| 5 | Retail Connect (gated on Phase 4) | Planned |
| — | Manufacturer corroboration (exact variant), FSSAI rules registry, Twilio bot, background jobs, reports | Planned (roadmap preserved) |

### Phase 2: Low-friction product experience (2026-12-05)

"Tested (E2E)" means checked in a real browser against the production build (`next start`) with playwright-cli.
"Live" means the real server talked to real Open Food Facts staging. "Sample" means a badged fixture. Screenshots are in
`../testdata/e2e/`.

| Req | Implementation | Test | Status |
|---|---|---|---|
| Home: three discovery routes + Recently checked + sample section (decode hero kept on desktop) | `app/page.tsx`, `components/RecentList.tsx` | E2E 360/412 px and 1366 px; no horizontal scroll at 360 px | Tested (E2E) |
| Barcode: native `BarcodeDetector` + camera; typed barcode, Search and Photo always visible; GTIN check digit before any lookup | `app/barcode/BarcodeScreen.tsx`, `productView.ts` `gtinValid` | Unit; E2E: typo caught; live lookup → Quick View | Tested (E2E, live OFF) |
| Barcode camera path (detect → lookup → Quick View) | `BarcodeScreen` | E2E with a **stand-in** detector and a synthetic camera stream (the real detector is absent on Windows Chromium) | Tested (simulated detector). **Real Android Chrome device test still needed** |
| Browser fallback | `cameraBarcodeSupport()` | Pixel-emulated Chromium (no detector) and WebKit iPhone 15 (no detector, no getUserMedia): message shown, typed lookup reaches Quick View | Tested (E2E). **A real iOS Safari device is still needed** |
| Progress kept across fallbacks (typed barcode, search text) | `AppState.barcodeDraft`/`searchDraft` | E2E barcode → search → back | Tested (E2E) |
| `GET /api/products/barcode/:code`: catalogue first, then OFF; public, per-IP limit; 404/429/503/422 kept distinct | `app/api/products/barcode/[code]/route.ts`, `server.ts` `publicRoute` | curl: cached ok, fresh ok, 404, invalid; E2E mocks for 429/503/offline | Tested (live) |
| Shared Supabase throttle (`fn_hit_ip`): per-IP route limit and OFF `off:product` budget | `server.ts`, `lib/off/index.ts` | Live requests succeeded through both limiter calls (a failing limiter returns 503 by design) | **Tested (live integration)** |
| Failure states: not found, rate limited (429), OFF unavailable (503), offline; Retry; fallbacks | `BarcodeScreen`, `productView.ts` `barcodeView` | Unit + E2E (route mocks) | Tested |
| OFF record with `nutrition: {}` → identified, no nutrition, photo prompt (not "unrecognised") | `mapper.ts` (fix), `ProductScreen` | Real fixture `off-v3.6-product-no-nutrition.json` + live E2E | Tested |
| Search: RAHASYA checked catalogue only, debounced, no OFF calls; grouped by product, exact variant picker; empty → barcode/photo | `app/search/SearchScreen.tsx`, `/api/products/search`, `groupVariants` | Unit; E2E sample search; live search on the empty catalogue → "not in catalogue yet" + fallbacks | Tested (logic, sample, live empty). **Not a fully working feature until real catalogue records exist** |
| Variant/pack selection | `SearchScreen`, `BarcodeScreen` (catalogue barcode with several variants) | Unit (`groupVariants`, `barcodeView` variants) | Tested (logic). No real multi-variant data exists yet for E2E |
| Field-level confirmation: "Confirm the clear values" confirms only awaiting rows; needs-review/unreadable rows stay flagged and blocked; Continue once ≥ 1 value is confirmed | `ScanScreen`, `confirm` route, `canOpenResult` | Unit; E2E sample clear (4 taps to Quick View) and partial (Protein stays "Not readable") | Tested (sample). Confirm route change Implemented (live photo needs the Gemini run in Phase 4) |
| Essentials first; other values under "More values" | `ScanScreen`, `nutrition/essentials.ts` | E2E | Tested (E2E) |
| Quick View: product, source stamp, freshness (retrieved vs checked), OFF attribution + link, missing list (never 0), portion chips from label data only, essentials with "How was this calculated?", progressive disclosure (all values, trust panel), Rahasya Connect for package data | `app/product/ProductScreen.tsx`, `productView.ts`, `LensRowView`, `TrustPanel` | Unit; E2E; values hand-checked (Bourbon 60 g: 22.2 g sugars, 296 kcal, sodium 0.1 g) | Tested |
| "These values match my packet" (OFF → user_confirmed, keeps OFF source; this session only) | `ProductScreen` | Logic tested in Phase 1 (`confirmRecord`) | Implemented (UI not E2E-tested) |
| Family Lens / Compare from Quick View: only for persisted scans and samples; OFF/catalogue records are view-only until Phase 3 | `quickActions` | Unit; E2E regression: sample → /choose (4.2 vs 7.4 g) and /family | Tested |
| Recently checked + saved: **on this device** (localStorage, identifiers only), one tap to reopen with no photo; saved survives the cap; tampered entries rejected; storage failure reported, not faked | `lib/recents.ts`, `RecentList`, `ProductScreen` (`?open=`) | Unit; E2E Chromium + WebKit reopen in 1 tap | Tested (device-only). Server-side saved products need **both** migration 0003 (not yet run) **and** a `/api/saved` route (not built). The `saved_products` table alone is not live persistence |
| Sample barcode mode replays the **captured** OFF record, badged "Sample — not live" | `fixtures` `sampleBarcodeView` | Unit | Tested |
| Lint errors in changed screens fixed (AppState → external store via `useSyncExternalStore`; Scan derived phase; Choose/Family async-only state) | as listed | `eslint`: 0 problems | Tested |

**Measured journeys** (production build, Pixel emulation, one automated run, 2026-12-05). Timings are automation
timings, not human ones, and include server and OFF latency only:

| Journey (from home) | Taps | Time to Quick View |
|---|---|---|
| Barcode, live OFF (typed 13 digits) | 2 | 5.3 s (server: per-IP limit + catalogue check + OFF fetch) |
| Photo label, sample "clear" (confirm clear values) | 4 | 0.2 s (sample, no AI call) |
| Search, sample catalogue (typed "oat") | 2 | 0.1 s (sample) |
| Reopen from Recently checked (live OFF record, cached) | **1** | 0.9 s |

### Demo blocks 2 + 4 (2026-12-05, before Round 2)

| Req | Implementation | Test | Status |
|---|---|---|---|
| Compare for barcode (OFF) products: same exact category tag + `en:india`, at most 2 v2 searches (specific tag, then parent only if fewer than 2 eligible), ranked locally by `findAlternatives` (direction per goal, same basis and unit), community group, coverage `totalMatchingRecords/fetched/evaluated/eligible` | `lib/off/candidates.ts`, `/api/products/compare`, `components/CommunityCompare.tsx`, `VersusCard` (higher/lower wording, "retrieved" date) | `tests/compare-bourbon.test.ts` on **real** captured searches (`off-v2-compare-*.json`): Bourbon → 35 matching, 34 fetched, 20 evaluated, 11 eligible; top "7 Grain Breakfast Cookie" 37.0 → 5.8 g with sodium/fat trade-offs; protein uses `>`; live endpoint returned the identical result | Tested (live + fixture). **The demo pair still needs hand-checking against the physical packets** |
| Same product in another pack is never an alternative (Britannia Bourbon 120 g excluded) | `alternatives.ts` E11 | `compare-bourbon.test.ts` | Tested |
| Remote nutrient filters | — | Not used: staging ignores them (Phase 1 finding) | Local filtering only |
| Category/country tag filter honoured by staging | — | Live probe: chocolate-biscuits + India → 35 records, all carrying both tags | Tested (live) |
| Family Lens for barcode/catalogue products: on-device `familyLens()`, illustrative self-consented profiles, no DB writes, nothing to AI | `FamilyScreen` (`local`) | E2E | Tested (E2E) |
| Offline compare (sample mode) replays the real recorded searches through the same pipeline | `fixtures/sampleCompare.ts` (lazy-loaded) | E2E with **all `/api` requests blocked** → same coverage and top result | Tested |
| Retail Connect (simulated): item master with real barcodes and simulated prices; bounded lookup queue (2); checkout never waits; status chips; partial total for unknown prices; manual price labelled; per-100 g and per-pack summary from the engine; no basket-wide sum; customer consent (unticked), optional prices, number confirmation, `wa.me` link only after all three; message built from real bill data; nothing stored server-side | `retail/basket.ts`, `retail/store.ts`, `retail/liveLookup.ts`, `fixtures/sampleRetail.ts`, `app/retail` | `retail/basket.test.ts` (6, including concurrency peak = 2); E2E live (4 items + unknown barcode → statuses, partial total, consent gating, link content) and offline (APIs blocked) | Tested. Session-only: no shareable link and no migration 0004 (the hashed-token design is documented in the plan, not built) |
| Demo script, warm-up commands, fallback table, Q&A | `DEMO.md` | Fallbacks rehearsed in the browser | Done |

## Blockers / missing inputs

| Item | Unblocks | Owner |
|---|---|---|
| `ANTHROPIC_API_KEY` (or `ant auth login` locally) | Live extraction, TC-EX-01, TC-IQ-06..08, TC-SEC-16 live, TC-PERF-01, TC-ACC-01 | Team |
| Supabase project: run `supabase/migrations/0001_init.sql`; enable anonymous sign-ins + Turnstile CAPTCHA; URL + anon + service-role keys | All live routes, TC-SEC-01..04/11/12/14/15, TC-CON-* | Pipe |
| Turnstile site + secret keys | TC-SEC-05..07, anonymous sign-in | Pipe |
| GitHub remote + Vercel project + env vars | Push, deploy, TC-OPS-01, G3 | Pipe |
| Two reconciled transcription sheets (4–6 real packs, ≥1 pair) | Real catalogue, TC-ALT-01 on real data, audit sheet | Voice + Brain/Pipe |
| Native-speaker-reviewed Kannada strings | T-27, TC-I18N-01 | Voice/Face |
| Holdout photos | QUALITY_V1 tuning, TC-IQ-01..05, TC-ACC-01 | Voice |
| Approval to run migrations 0002 + 0003 | OFF DB cache, saved products, OFF/catalogue scans | You |
| Real-product photos in `testdata/` (clear label, difficult label) | Phase 4 real-product tests | Team |
| Real Android Chrome phone (native BarcodeDetector + camera) and a real iPhone (Safari) | Device-level barcode tests | Team |

## Results log

| Date | Commit | Suite | Pass | Fail | Not run | Notes |
|---|---|---|---|---|---|---|
| 2026-12-05 | c5fff96 | `npx vitest run` | 115 | 0 | — | engine, provenance, validation, extraction, upload, quality, alternatives, catalogue sheets, family lens, portion, rahasya, copy |
| 2026-12-05 | c5fff96 | `tsc --noEmit` | ✓ | — | — | |
| 2026-12-05 | c5fff96 | `next build` | ✓ | — | — | |
| 2026-12-05 | c5fff96 | TC-SEC-13 grep of `.next/static` | ✓ (0 hits) | — | — | |
| 2026-12-05 | c5fff96 | Fixture E2E, production build, mobile viewport (playwright-cli) | clear, partial, unreadable → manual; consent refuse/accept; lens values; calc + trust expanders; alternative + trade-off; no-alternative; list add/reload/remove; Rahasya full flow | 0 after fixes | live mode | 4 UI bugs found and fixed in c5fff96 |
| 2026-12-05 | uncommitted (Phase 1) | `npx vitest run` | 182 | 0 | — | Baseline 119, plus 63 new: OFF client 15, mapper 21, lookup 7, freshness 6, alternatives 9, portion 5 (one existing alternatives test tightened to expect `basis_mismatch`) |
| 2026-12-05 | uncommitted (Phase 1) | `tsc --noEmit` | ✓ | — | — | |
| 2026-12-05 | uncommitted (Phase 1) | `next build` | ✓ | — | — | Route list unchanged (no new routes in Phase 1) |
| 2026-12-05 | uncommitted (Phase 1) | `eslint` | 5 errors, 3 warnings | — | — | **Identical to the c78bef5 baseline** (pre-existing `react-hooks/set-state-in-effect` in AppState/Scan/Family/Choose, 3 unused-var warnings). None introduced |
| 2026-12-05 | uncommitted (Phase 1) | TC-SEC-13 secret scan of `.next/static` (service role, Gemini, Turnstile secret, OFF contact) | ✓ (0 hits / 27 files) | — | — | |
| 2026-12-05 | — | OFF staging capture (6 GETs, ~7 s apart) | v3.6 found 200, not-found 404, v2 search 200 ×4 | — | — | Nutrient filters were not honoured by staging |
| 2026-12-05 | uncommitted (Phase 2) | `npx vitest run` | 217 | 0 | — | +35 since Phase 1: productView 22, recents 5, mapper +1 (no-nutrition record), copy rules +7 (one per new screen/component file) |
| 2026-12-05 | uncommitted (Phase 2) | `tsc --noEmit` | ✓ | — | — | |
| 2026-12-05 | uncommitted (Phase 2) | `eslint` | 0 errors, 0 warnings | — | — | Was 5 errors + 3 warnings (pre-existing); all fixed |
| 2026-12-05 | uncommitted (Phase 2) | `next build` | ✓ | — | — | New routes: `/barcode`, `/search`, `/product`, `/api/products/barcode/[code]`, `/api/products/search` |
| 2026-12-05 | uncommitted (Phase 2) | TC-SEC-13 secret scan of `.next/static` | ✓ (0 hits / 31 files) | — | — | |
| 2026-12-05 | uncommitted (Phase 2) | E2E playwright-cli (Pixel Chromium, WebKit iPhone 15, 1366 px desktop) | home, live barcode (Good Day, Bourbon, no-nutrition record), typo, 429/503/offline/404 mocks, simulated camera detect, WebKit fallback, sample photo clear/partial, sample search, live empty search, recents reopen, save, Compare/Family regression | — | Real devices | Found and fixed: duplicated pack text, `nutrition: {}` treated as unrecognised, zero-value Quick View falling into the empty state, "Data checked" wording on community records |
| 2026-12-05 | uncommitted (Block 1 prep) | PGlite (PostgreSQL 17.5, in-memory) dry run, `supabase/checks/pglite-dryrun.mjs` | 43 | 0 | Supabase run | 0001 + seed (3 scans / 27 rows) → 0002 → 0003 → re-runs (0002 after 0003 does not narrow) → P1/P2 read-only → privileges per role → RLS as real roles (owner-only log, cross-household denied, cache service-role only) → rollback blocked by a post-0001 row (schema intact) → clean rollback (rows kept) → re-apply; unexpected / multi-column / unknown-set CHECKs abort with a diagnostic and apply nothing |
| 2026-12-05 | uncommitted (Block 1 prep) | `npx vitest run` | 231 | 0 | — | +14 static SQL safety tests (`tests/migrations.test.ts`) |
| 2026-12-05 | uncommitted (Block 1 prep) | `tsc --noEmit` / `eslint` / `next build` | ✓ / 0 problems / ✓ | — | — | |
| 2026-12-05 | uncommitted (demo blocks) | `npx vitest run` / `tsc` / `eslint` / `next build` | 244 / ✓ / 0 problems / ✓ | 0 | Real phone, Vercel | +8 since Block 1 prep: Bourbon real-data comparison 4, retail 6, quickActions updated (net). Live compare: 11.4 s uncached, 2.4 s cached (server-side, this PC) |
| 2026-12-05 | uncommitted (demo UI + team packs) | `vitest` / `tsc` / `eslint` / `next build` | 249 / ✓ / 0 problems / ✓ | 0 | Real phone | Espresso & Turmeric dark theme through tokens (all text ≥ 6.2:1 contrast); glow, laser, sheen, page-in, stagger, answer count-up (reduced-motion safe). Team packs verified live on OFF: Boost 8909106018327 (complete; Compare "More protein" → Horlicks), Dairy Milk 7622202818332 (no name; Compare "Less sugar" → Amul sugar-free 0.5 g), Frooti 8902579000738 (not on OFF → photo path). Malformed category tags skipped. Offline replays captured for both; `tests/demo-packs.test.ts` |
| 2026-12-05 | uncommitted (final pre-Round-2) | Full functionality sweep (Playwright, production build, live OFF): 22 flows | 21 + 1 verified by hand | 0 | Live photo→AI (no test photos provided) | Home/journey, live barcode Boost/Dairy Milk, chips + calculation trail (35 × 4.5 ÷ 100 = 1.575 → 1.6 g), save, compare both goals, family, Frooti not-found, one-tap reopen, sample photo clear/unreadable, search live/sample, retail live with consent gating, Rahasya Connect, 429/503 messages, offline replay with all APIs blocked, no overflow at 360 px. Page errors 0. Kannada removed from UI and title; new hero (ScanStoryHero, numbers from the recorded Boost record via the engine), glass UI, `/journey` page. Tests 251, lint 0, build ✓ |
| 2026-12-06 | final-build (Phase A baseline) | `tsc` / `vitest` / `eslint` / `next build` | ✓ / 251 / 0 problems / ✓ | 0 | — | Baseline before Phase A |
| 2026-12-06 | final-build (Phase A) | Perf baselines (this PC, production `next start`, live Supabase + OFF staging) | barcode lookup cached 0.7–2.5 s, unknown code 1.8–5.1 s; compare 2.7 s (DB cache warm) / 0.67 s (memory); earlier cold compare 11.4 s | — | Phone | Quick View TTI, emulated mid-range Android (4× CPU, ~Fast 3G), 3 runs: barcode screen ready 3.5–3.9 s; Find → Quick View interactive 2.5–4.0 s; Quick View cold load 3.2–4.3 s (`tests/e2e/perf.spec.ts`) |
| 2026-12-06 | final-build (Phase A) | **SANITY_V1 Glucon-D regression** on the real captured record (`__fixtures__/rahasya-compare-candidate-glucond.json`: energy 360 kcal, carbohydrate 90 g, sugars 0 g, first ingredient "Dextrose (Glucose) (99.4%)") | suspicious (`zero_sugar_but_sugar_ingredient`); excluded from ranking (`data_suspicious`, counted in coverage `suspicious`); shown with "Looks inconsistent — check the packet" | 0 | — | High-fibre biscuit, maltitol product, plain starch NOT flagged (`sanity.test.ts`, 24 tests); E2E SC-04 |
| 2026-12-06 | final-build (Phase A) | `tsc` / `vitest` / `eslint` / `next build` | ✓ / **330** (26 files) / 0 problems / ✓ | 0 | — | +79: sanity 24, barcode symbology (S3) 31, discovery 14, user names 4, productView +1, copy rules for new files |
| 2026-12-06 | final-build (Phase A) | Secret scan `.next/static` (`scripts/secret-scan.mjs`) | ✓ 0 hits / 39 files, 4 server-only values + key patterns | — | Mobile bundle (E) | |
| 2026-12-06 | final-build (Phase A) | Playwright E2E, production build, 360 / 412 / 1366 px: `@visual` (13 screens: screenshots to `testdata/visual-qa/`, axe WCAG 2.1 AA serious/critical = 0, no overflow, no console errors) + `@journey` (23 scenarios) | **111 / 111** | 0 | Real phone (S6 final, E) | Found and fixed during the run: evidence pill overflow at 360 px (468 px), malformed `<dl>` (axe), unlabelled file input (axe), Glucon-D flag missing in Quick View (ingredients not carried) |
| 2026-12-06 | final-build (Phase A) | `@repeat` 10× robustness (m412): live scan with ≤3 s random delay; injected 429/503/offline then retry; recovery | **30 / 30** | 0 | — | |
| 2026-12-06 | final-build (Phase C) | `tsc` / `vitest` / `eslint` / `next build` / secret scan | ✓ / **384** (33 files) / 0 problems / ✓ / 0 hits (43 files) | 0 | — | +54: familyStatus boundaries 49.9/49.96/50/100/100.1 %, reached-never-red, neutral, incomplete, child band, no reference (19); references (WHO sodium adult only, derived sat-fat formula, sugars never compared) ; totals 4; sync 7 (concurrent fields, conflict reported, delete beats offline edit, two devices, entry LWW, member tombstones entries, replay idempotent); amounts 6; store 7 (rollback on failed save); observations 2; privacy boundary 4 |
| 2026-12-06 | final-build (Phase C) | Playwright `@visual` + `@journey` + `@family` (360 / 412 / 1366, production build) | **141 / 141** | 0 | Real phone | Family journeys FM-00..10: add self / adult needs consent / Who is this for → Add to today → day with icon + words + % → Undo / looking never logs / personal limit → "Over the limit" / child gets no adult values / portion edit recomputes / remove one member / delete all / JSON export. Found and fixed: ok-green text 4.4:1 on its wash (darkened to #256B43), duplicate sample label, "No reference set" clutter |
| 2026-12-06 | final-build (Phase B part + D part) | `vitest` / `tsc` / `eslint` / `next build` | **397** / ✓ / 0 / ✓ | 0 | Live Gemini call (cost approval) | "Why this?" panel (E2E CP-01 opens it at 3 widths). Bill facts + insight validation: schema → fact ids → kind truth (top source really highest) → number guard (incl. Kannada digits) → no extra item names; < 2 valid → labelled template (13 tests). Facts carry no prices or customer data. E2E `@retail` 6/6 (template labelled; dropped AI sentence disclosed). **Live AI call not made yet** |
| 2026-12-06 | final-build (Phase B complete) | `tsc` / `vitest` / `eslint` / `next build` / secret scan | ✓ / **464** (39 files) / 0 problems / ✓ / 0 hits (45 files) | 0 | Real phone | +: snapshots 4 (round trip, copy, tamper, clear), labelIntel 24 (4 allergen states incl. INS sulphite + "may contain", diet veg/Jain/vegan, decoder INS/E-numbers/percent guard/no harm words, sugar-name count, teaspoons table + missing → null), privacy +2 (sw.js never caches /api, no storage access) |
| 2026-12-06 | final-build (Phase B complete) | Playwright full suite, production build, 360 / 412 / 1366 | **263 / 264** | 1 flaky | — | New: SV-02 saved product reopens with every /api blocked in a new page (0 API calls), SV-03 clear all, LI-01/02 label intelligence, PWA-01 manifest, PWA-02 network OFF → Saved + saved product open from the SW shell + IndexedDB, no /api in caches. Flaky: visual "family dashboard" timed out once at m412 under 4 workers; 9/9 when re-run alone |
| 2026-12-06 | final-build (Phase D complete) | `tsc` / `vitest` / `eslint` / `next build` / secret scan | ✓ / **499** (43 files) / 0 problems / ✓ / 0 hits (45 files) | 0 | Live AI, Supabase 0004 | +35: retail safeguards 6 (S2 late/out-of-order, S1 bill serialisation, S5 price parsing, S3 store code, CSV), S1 static grep 2, share tokens 5, share routes S4 5, 0004 static 3, concern draft 8 + route 6 |
| 2026-12-06 | final-build (Phase D complete) | PGlite 0004 dry run (`supabase/checks/pglite-0004.mjs`) | **16 / 16** | 0 | Supabase run (approval) | |
| 2026-12-06 | final-build (Phase D complete) | Playwright full suite 360 / 412 / 1366, production build | **285 / 285** | 0 | Real phone | New: RT-03..07, RC-01, visual Phase D (retail bill, consent, Rahasya Connect). Fixed from visual QA: sheet hidden behind bottom nav, chip overlap at 360 px |
| 2026-12-06 | final-build (submission) | `tsc` / `vitest` / `eslint` / `next build` / secret scan | ✓ / **501** (43 files) / 0 problems / ✓ / 0 hits (46 files) | 0 | Live AI, real phone | +2: sw.js parses; privacy |
| 2026-12-06 | final-build (submission) | Playwright full suite incl. `@demo` 360 / 412 / 1366, production build | **294 / 294** | 0 | Real phone | DEMO-01 9-step journey (live screens, recorded fixtures behind /api, no paid AI call) and DEMO-02 (every /api blocked) at all 3 widths, 0 console errors. Fixed: offline reopen needed the page's static files (SW now precaches each shell page's assets) and logged Next's RSC-fetch warning (offline taps now do a plain page load). New: home "What RAHASYA does", More → Judges' requirements (visual QA 360/412/1366, axe 0) |
| 2026-12-06 | final-build (submission) | **Live Gemini** (approved by user): `LIVE_AI=1 npx playwright test live-ai.spec` | 3 calls: bill summary ×2, concern draft ×1 — all `source: ai`, 0 dropped | 0 | — | Call 1 exposed raw ids ("total_sugars") and English copied into text_kn → fact wording + prompt fixed, non-Kannada text_kn dropped (unit test); call 2 natural sentences, all passed validation |
| 2026-12-06 | final-build (redesign) | Full gate after the visual redesign (dark cocoa + saffron, Fraunces display, arched food-photo cards, floating nav) | tsc ✓ · vitest **503** · eslint 0 · build ✓ · secret scan 0 · Playwright **294 / 294** (axe serious/critical 0 at 360/412/1366) | 0 | Real phone | Fixed on the way: IndexedDB writes (family, saved copies) now resolve on transaction commit, not request success (a reload right after Save could lose the write); camera viewers kept black; visual QA waits for photos |
| 2026-12-06 | final-build | **Live Supabase** after the owner applied 0002→0003→0004: service-key checks on `share_links` | insert ✓, personal-key payload refused (23514) ✓, >30-day expiry refused (23514) ✓, anon read denied (42501) ✓, revoke ✓ | 0 | Browser click-through (needs Turnstile) | One revoked check row left; expires in 7 days |

## 9. Stitch UI rebuild, Phase 2 (Home, Scan Food, Review Label, Review Details, Calculate Portion)

| Req | Implementation | Test | Status |
|---|---|---|---|
| Home (corrected) | `app/page.tsx` | `stitch.spec.ts` home_dashboard | Implemented; differences listed below |
| Scan Food, inline search (G3) | `app/scan/ScanFoodHome.tsx`, `app/search/SearchScreen.tsx` `SearchPanel` | `@entry`, `@stitch` | Tested (fixture E2E) |
| Review Label: crop / rotate / zoom, blur + low light only (G6) | `app/scan/ReviewLabel.tsx`, `lib/imageEdit.ts` | `imageEdit.test.ts`, PH-01..08 | Tested (fixture E2E) |
| Review Details, basis view, per-field verification badges (G1) | `app/scan/ReviewDetails.tsx`, `nutrition/basisView.ts` | `basisView.test.ts`, `@verify` | Tested (fixture E2E) |
| extract (mocked AI), PATCH, confirm, column routes | unchanged routes | `app/api/scanRoutes.test.ts` | Tested |
| Calculate Portion, save, add to log | `app/product/CalculatePortion.tsx` | `@family`, SC-01, SV-01..03 | Tested (fixture E2E) |
| English / Kannada parity for Phase 2 screens | `messages/*.json` | `messages/parity.test.ts`, `@stitch a11y` | Tested; Kannada needs native review |

### Intentional differences from the Stitch export

| Screen | Difference | Reason |
|---|---|---|
| All | Bell has no unread dot; bell and profile do nothing | Owner decisions; no notifications exist (G4) |
| All | Product photos and member avatars are icon tiles / initials | The original image assets are not available |
| All | One avatar colour and initials per member | The export's own screens disagree (AN peach on Scan, mint on Home; "RJ" vs "RA") |
| Home | "Rao Family" and focus labels exist only in the test capture | No household name or structured focus field (Phase 4); real title is "<own name>'s Family" |
| Home | Ananya "Approaching", not "On track" | Existing status thresholds kept |
| Home | "Portions logged" 3, not 2 | The sample figures themselves need three logged entries |
| Home | No "Needs attention" card on a recent check | Recent entries do not store a verification result |
| Review Label | Badge reads "Label area", not "Detected label area" (owner decision, Phase 3) | No label detection exists; the dashed frame is only the crop guide |
| Review Details | "N value(s) need review" line | Safety message: those values are left out of every calculation |
| Calculate Portion | Pack / half pack / piece chips when the label supports them; member targets also show "Logged today" | Existing supported portions and day context kept |
| Scan Food | "Enter values manually" appears when Help is open | Manual entry kept without changing the default layout |
