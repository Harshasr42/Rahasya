# RAHASYA — final report (submission, 2026-12-06)

Branch `final-build`. Not deployed, not merged. Migrations 0002 → 0003 → 0004 applied to Supabase by the owner on 2026-12-06.
This report does **not** claim zero defects. Numbers are from the last full gate (see TRACEABILITY.md).

## 1. Working live
Tested against the real services from this laptop:
- Barcode lookup: catalogue → Open Food Facts (OFF staging host, real India data), timeouts, alternate GTIN forms,
  check digits by symbology, store codes, not-found recovery.
- Quick View: portion chips, exact-decimal calculation with "How was this calculated?", provenance and freshness,
  SANITY_V1 flag (Glucon-D), sugar in teaspoons, allergen / diet states, ingredient decoder.
- Compare alternatives from OFF with "Why this?" (source, date, counts, rank reason); two-product A/B compare.
- Retail Connect PNG bill card (deterministic `next/og`), share sheet or download.
- AI bill insights (Gemini `gemini-3.5-flash-lite`, 2026-12-06, 2 live calls via `tests/e2e/live-ai.spec.ts`,
  `LIVE_AI=1`): all insights passed the validation chain (schema → fact ids → kind truth → number guard → names).
  The first call showed raw ids and copied English into the Kannada field; the prompt and fact wording were fixed and
  non-Kannada "Kannada" text is now dropped. Template fallback is still used whenever the AI fails a check.
- AI complaint draft (Gemini, 1 live call): passed the guard (no invented numbers, no "submitted"/verdict wording).

Working on the device (no server involved):
- Family Lens: profiles (children never get adult values), per-member limits, daily log, green / amber / red day,
  "Who is this for?", export / delete — IndexedDB only.
- Saved products: full snapshots in IndexedDB, open with the network off; PWA shell (service worker caches only
  pages and static files).
- Retail Connect counter (simulated store): repeat scan, store codes, manual name/price, Undo, partial totals,
  consent + number confirmation + WhatsApp hand-off; phone number in memory only.
- Rahasya Connect: evidence photos kept in memory, editable draft, copy, official FSSAI portal link.

## 2. Fixture-tested (recorded data / mocks — not yet against the live service)
- AI failure paths (timeout, invalid JSON, invented numbers, wrong "top" item, submission wording) → template:
  unit-tested with recorded/mocked answers.
- WhatsApp Kannada voice assistant: webhook signature, 24-hour window, per-number rate limit, Sarvam STT/TTS,
  intents, no audio stored — **"Fixture-tested — not yet live"**.
- Share links: token/hash logic and routes (S4 tests with mocked Supabase); migration 0004 PGlite dry run 16/16.
  Live database (2026-12-06): table present; insert, revoke, personal-key refusal, >30-day refusal and anon-read denial
  all checked with the server key. The full click-through needs the Turnstile person check, which automation can't
  pass — not yet tested end to end in a browser.
- The @demo journey: DEMO-01 (live screens, recorded fixtures behind /api) and DEMO-02 (every /api blocked) at
  360 / 412 / 1366 px.

## 3. Waiting on credentials
- Sarvam API key; Meta WhatsApp test number, token, app secret and verify token.
- Vercel production deploy (then add the Turnstile hostname, set the production OFF base URL); merge to `main`.

## 4. Waiting on real-device tests
- Camera barcode reading on a real Android phone and iPhone (BarcodeDetector + zxing-wasm fallback).
- Live label photo → AI extraction (no real label photos supplied yet).
- PWA install and offline use on a phone; WhatsApp hand-off on a phone with WhatsApp installed.
- Usability round with people who didn't build it (S7) — not done.

## 5. Needing an external integration
- A real store POS / item master for Retail Connect (prices, taxes, transactions) — the counter is simulated.
- Rahasya Connect cannot submit to FSSAI; it opens the official portal for the user.
- Capacitor Android / iOS app: not built (no Android SDK on this laptop; descoped for submission).
- A larger checked catalogue (team double-transcribed packs); today most products come from OFF community data.

## 6. Known limitations
- OFF is community data: categories can be broad or wrong (e.g. odd alternatives); records are labelled and checked by
  SANITY_V1, but not every error is caught.
- Label-claim check ("low sugar" etc.) is **not shipped**: thresholds not yet verified against the FSSAI clauses.
- Reference files in `src/data/refs` are "transcribed" (INS subset from Codex CXG 36-1989; allergen/diet word lists
  compiled by the team); matching is word-based, so "not found" never means "free of".
- Kannada strings are AI-translated and **pending native review**; the language switch is parked.
- One visual E2E (family dashboard) timed out once under 4 parallel workers and passed when re-run alone.
- Offline: only pages and files the service worker has cached open without a network; lookups need the network.
- Retail dashboard counts and the bill live in this tab only.
- Private links need an anonymous session, which needs the Turnstile check; today that check is shown only on the
  label-photo screen, so a shop that never photographs a label sees "do the one-time person check first".

## 7. Verified comparison engines (added 2026-12-06)
Pure, tested TypeScript in `src/nutrition/`: `identity.ts` (GTIN check digit, five identity statuses, market stays UNKNOWN when unknown),
`fieldValidation.ts` (per-field VALID / ZERO_DECLARED / NOT_DECLARED / MISSING / SUSPICIOUS / INVALID and an overall
VERIFIED … IDENTITY_MISMATCH status, reusing SANITY_V1), `comparability.ts` (food groups from Open Food Facts category tags; never an AI guess),
`multiNutrient.ts` + `compareConfig.ts` (IMPROVED / WORSENED / SIMILAR / UNKNOWN on one basis; configurable heuristics, **not clinical thresholds**),
`recommendation.ts` (eligibility gates, six recommendation classes, ranking of eligible options only, no forced winner).
Every candidate carries an `assessment`; the compare screen shows it (`VerdictPanel`). The class always comes from this code; no AI call is involved.
Example: Boost vs Gits Khatta Dhokla is now "A trade-off" (sodium and salt up), not a recommendation.
Tests: `src/nutrition/identity.test.ts`, `assessment.test.ts`, `tests/engine-boundary.test.ts`, updated `tests/compare-bourbon.test.ts`.

**Not implemented in this pass (deliberately):** the A/B screen (`CompareHub`) does not yet show the verdict class; label-upload candidates are not given
`USER_UPLOADED_LABEL` / `VISION_AI_EXTRACTION` provenance objects (OFF candidates are); no manufacturer or government-database lookup exists.
Family Lens remains device-only by design: there is no server-side medical report storage, encryption at rest, roles/RLS, malware scanning or MFA,
and no legal-compliance claim (DPDP) is made. Real-pack checks of Dairy Milk, Happy Happy, Boost, Frooti and Lays are still pending.
