# RAHASYA Final Build: light redesign, judges' requirements, mobile app

## Context
Round 2 of HackBites is over. Phases 1–2 and the demo blocks are done on `round2-demo`: 251 tests, lint 0, build ✓.

The judges asked for four things, which come **first**:
1. Family Lens that really works: profiles, per-member limits, a daily log, and a green/amber/red dashboard.
2. A bill → AI analysis → visual WhatsApp summary.
3. Compare: explain *why* an alternative is suggested and *where* it comes from, plus a two-product scan-to-scan compare.
4. A Kannada voice assistant on WhatsApp.

The user also wants:
- a complete, smooth, light redesign;
- a mobile app;
- every known flaw fixed;
- extra features that raise the impact, **without overwhelming users**: only 5–6 core features show, and everything else sits inside them.

The master mandate and the "Final technical corrections" are binding and are built into the plan below.

**How I'll work.** Phases run back to back with no approval stop between them. I'll stop only for:
- running migrations, a production deploy, or merging into `main`;
- missing credentials;
- anything that costs money.

**Before** each phase I record the test baseline. **After** each phase I run typecheck, unit tests, lint, the production build, the relevant integration and E2E tests, and the secret scan, and record the measured numbers in TRACEABILITY.md. I'll update memory to match: the newer instruction replaces the old note that I stop after every phase.

**About the phase numbers.** "Phases 1–2 done" refers to the **old** roadmap. The detailed sections below are numbered 0–10, and they are grouped into **5 delivery phases (A–E)**. None of them is assumed done; each one starts by checking the current repository for what really exists.

## Final production safeguards (binding; every phase report states how each relevant one was met)

| # | Safeguard | Phase that proves it |
|---|---|---|
| S1 | Customer phone numbers are **never** written to the database, logs, analytics or CSV exports. They exist only in memory during the approved share step, and are cleared on share, cancel, new bill and page unload. A grep and runtime test prove it | D (checked again in E) |
| S2 | Checkout stays responsive during slow lookups. Each line shows pending, completed or failed. Every lookup carries its **bill ID and session ID**, so a late response for an old bill is discarded and never changes the next bill. Tested with delayed and out-of-order responses | D |
| S3 | Check digits are validated by symbology (EAN-13, EAN-8, UPC-A, UPC-E, GTIN-14). Store-internal codes (EAN-13 prefixes 20–29, store item codes) are **accepted** and looked up in the store item master, never rejected as typos. Search and the label photo stay available. Table-driven tests | A (barcode), D (retail) |
| S4 | **CORS is never treated as authentication.** Every request from the mobile app to the server is authenticated (Supabase anonymous JWT, verified on the server), authorised (RLS and ownership checks), validated (Zod) and rate-limited. Tests check that a request without a token, with a forged token, or for another user's resource is refused | E (audited for every new route in A–D) |
| S5 | A price is either **"entered by store"**, from a real price source, or **"Price unavailable"**. The app never invents a market price, discount or tax. Totals list how many items have no price | D |
| S6 | **Final visual QA** of Scan, Compare, Family, Saved, Retail Connect and Rahasya Connect. Screenshots at 360, 412 and 1366 px, reviewed for typography, whitespace, consistency, loading, error recovery and accessibility (axe scan plus keyboard). The findings are fixed and the screenshots saved in `testdata/visual-qa/` | A (baseline), checked again at the end of each phase, final in E |
| S7 | **Usability test:** team members who didn't build it complete the main workflows with no instructions. Confusing moments go in `docs/USABILITY.md` and are fixed or explained | E (a lighter round after A and C) |
| S8 | A passing build isn't "done". Every critical journey must pass its functional test in SCENARIOS.md | Every phase |

## The 5 delivery phases

| Phase | Covers spec sections | Result |
|---|---|---|
| **A: Foundation and redesign** | 0, 1, 2 | <ul><li>Baseline and issue register</li><li>The on-stage scan errors fixed</li><li>Scenario matrix</li><li>Sanity checks and scan reliability</li><li>Full light redesign with 5-tab navigation</li></ul> |
| **B: Understand, Compare, Remember** | 3, 4, 6 | <ul><li>Label intelligence</li><li>"Why this?" panel</li><li>Compare two products</li><li>Faster compare</li><li>Saved products in IndexedDB, PWA</li></ul> |
| **C: Family Lens** | 5 (+ family cart and weekly report) | <ul><li>Profiles, references, sync</li><li>Daily log</li><li>Green/amber/red dashboard</li><li>"Who is this for?"</li></ul> |
| **D: Act: Retail, AI, Kannada, WhatsApp, Rahasya Connect** | 7, 8, Rahasya Connect | <ul><li>Retail Connect complete</li><li>AI bill insights</li><li>Secure share links (0004)</li><li>Kannada and Listen</li><li>WhatsApp voice assistant</li><li>Rahasya Connect complete</li></ul> |
| **E: Mobile app, go-live, full regression** | 9, 10 | <ul><li>Capacitor app</li><li>Migrations, deploy and merge (each with approval)</li><li>Catalogue</li><li>Security review</li><li>Full regression and final report</li></ul> |

Phase A's first step copies this whole plan into the repo as **`app/docs/FINAL-BUILD-PLAN.md`**. Every phase prompt reads it from there, so the prompts still work after you clear the chat. At the end, each phase writes **`app/docs/PHASE-<X>-REPORT.md`**, and the next phase reads that report first.

---

## Phase prompts (paste one per fresh chat, in order; start with A)

### Prompt A: Foundation and redesign
```
RAHASYA Final Build: PHASE A (Foundation and redesign). Work in C:\dev\label-padho\app.

FIRST:
1. If app/docs/FINAL-BUILD-PLAN.md is missing, copy it from
   C:\Users\Harsha S R\.claude\plans\now-round-2-is-greedy-pike-of-31b33a86-a476-4975-9dde-430a27993588.md
2. Read the whole plan, plus app/AGENTS.md, DESIGN.md, TRACEABILITY.md, GUIDE.md and DEMO.md. The plan is the binding spec.
3. Create the branch final-build from round2-demo (local commits only).
4. Read the Next 16 docs in node_modules/next/dist/docs before writing any Next code.

DO (spec sections "Phase 0", "Phase 1", "Phase 2"):
- Baseline: run typecheck, vitest, eslint and next build. Record the performance baselines (cold and warm compare,
  barcode lookup, Quick View time to interactive) in TRACEABILITY.md.
- Write app/ISSUES.md: a real audit of every feature (working / partial / UI-only / broken / unreliable / insecure),
  including every known flaw listed in the plan.
- Reproduce the scan errors seen in front of the judges (production build, mobile emulation, console captured; go
  through the suspect list). Fix each root cause, add a regression test for it, and replace every raw error with a
  plain message and a next step.
- Write app/tests/SCENARIOS.md: every button and journey × every edge case listed in the plan. Map each row to a test.
  Add the 10× repeated-run and injected-failure Playwright suite.
- Trust hardening:
  - src/nutrition/sanity.ts: an approximate energy check that allows for fibre, polyols and rounding; hard checks;
    states consistent / suspicious / insufficient_data; flag, never reject; suspicious records never ranked; a
    documented Glucon-D regression on the real captured record; high-fibre and polyol products must NOT be flagged.
  - zxing-wasm web barcode fallback.
  - User-added names for records with no name, labelled "added by you".
- Full light redesign:
  - new tokens: ivory #FBF8F1 / white / charcoal #1E2421 / line #E7E1D6 / green #1F7A4D primary / saffron #F28C28
    highlight / ok, caution, over for Family only;
  - components in ui.tsx;
  - 5-tab BottomNav (Scan / Compare / Family / Saved / More) with everything else nested, as in the plan's
    information-architecture table;
  - every screen: one result → one plain sentence → one action → details collapsed;
  - smooth motion: View Transitions, spring sheets, skeletons, count-ups, all honouring reduced motion;
  - no fixture names in live mode;
  - rewrite DESIGN.md.
  Use the impeccable and emil-design-eng skills, then a finish review. No overflow at 360, 412 or 1366 px; contrast
  at least 4.5:1.
- Safeguards (see "Final production safeguards" in the plan):
  - S3: check digits by symbology, with store-internal codes accepted;
  - S6: baseline visual QA screenshots in testdata/visual-qa plus an axe scan;
  - S7: a light usability round;
  - S8: critical journeys must pass functional tests.
  The phase report states how each was met.

RULES:
- AI never does arithmetic.
- Missing values are never 0.
- Provenance on every value.
- No "verified", "safe" or "healthier" claims.
- Every string comes from src/messages/en.json.
- Keep every working feature.
- Never run migrations, deploy, push or merge to main.
- Ask only for credentials, cost, or destructive actions.

FINISH:
1. Run typecheck, vitest, eslint, next build, the Playwright E2E for SCENARIOS rows touched, and the secret scan of
   .next/static. All must be green.
2. Record the measured results in TRACEABILITY.md.
3. Commit on final-build.
4. Write app/docs/PHASE-A-REPORT.md: done, changed files, test numbers, open issues, blockers, exact next steps.
5. Update memory/round2-handoff-state.
6. Reply with a short report.
```

### Prompt B: Understand, Compare, Remember
```
RAHASYA Final Build: PHASE B (Understand, Compare, Remember). Work in C:\dev\label-padho\app on branch final-build.

FIRST:
1. Read app/docs/FINAL-BUILD-PLAN.md (the binding spec), app/docs/PHASE-A-REPORT.md, ISSUES.md, tests/SCENARIOS.md
   and AGENTS.md.
2. Verify what really exists in the code; don't trust the reports blindly.
3. Run and record the baseline: typecheck, vitest, eslint, build.

DO (spec sections "Phase 3", "Phase 4", "Phase 6"):
- Label intelligence, inside Scan → Details:
  - allergen and diet alerts in exactly 4 states (declared present / declared may contain / not found in the
    available ingredient information / insufficient information); never "safe" or "Jain-compliant";
  - ingredient decoder from versioned reference files in src/data/refs (FSSAI additive schedule, Codex INS, sugar
    aliases), each with source URL, version and date; plain function lines, no harm claims;
  - sugar in teaspoons, labelled "≈" and "total sugar"; added sugar shown separately;
  - label-claim check: ship a claim type only after verifying its threshold against the exact FSSAI clause
    (Labelling & Display 2020, Claims 2018 and amendments), cite the clause, and say "Worth checking".
- Compare:
  - "Why this?" panel with the real matching / fetched / evaluated / eligible counts, criteria, rank reason,
    trade-offs, freshness and reliability; suspicious records excluded and counted;
  - /compare for two products: A/B slots from barcode, photo, search, recent or saved; refactor BarcodeScreen and
    ScanScreen to return a product; src/nutrition/compareTwo.ts (compatible bases only, deterministic sentences,
    "can't compare" for missing values, allergen differences, NO overall winner); recent comparisons; optional
    family-member view;
  - performance: prefetch, a bounded cache with TTL and invalidation, real loading stages (no fake %), cold and warm
    latency measured before and after.
- Saved products in IndexedDB (full snapshots with provenance and sanity result): a /saved page with open, remove,
  clear all, a stale label and offline access; migrate the old recents once, keeping the tamper checks.
- PWA: manifest and a service worker that caches only the app shell and static files (never API responses, family
  or health data).
- Add every new scenario to SCENARIOS.md with passing tests: barcode+barcode, barcode+photo, photo+search, mixed
  bases, missing values, replace A/B, reopen, offline saved, refresh, browser restart.

RULES: the same as Phase A (no AI arithmetic, never 0 for missing, provenance, no unsupported claims, en.json
strings, keep working features, no migrations / deploy / push / merge to main).
Safeguards (see the plan): S4 for every new route (authenticated, owner-checked, validated, rate-limited; CORS is not
auth); S6 visual QA of Scan, Compare and Saved; S8 critical journeys pass their functional tests. The report states
how each was met.

FINISH: the full gate (typecheck, vitest, eslint, build, E2E incl. 10× runs, secret scan) → TRACEABILITY.md →
commit → app/docs/PHASE-B-REPORT.md → update memory → short report.
```

### Prompt C: Family Lens
```
RAHASYA Final Build: PHASE C (Family Lens, the judges' first requirement). Work in C:\dev\label-padho\app on branch
final-build.

FIRST:
1. Read app/docs/FINAL-BUILD-PLAN.md (spec section "Phase 5", plus the optional family cart and weekly report),
   PHASE-B-REPORT.md, ISSUES.md, SCENARIOS.md, components/family.ts, nutrition/familyLens.ts, api/profiles,
   api/targets, api/consents, and migrations 0001 and 0002.
2. Verify the code, then record the baseline.

DO:
- docs/family-data.md first: what lives on the device and what lives in Supabase, sync, offline, consent, user
  isolation, export (JSON), delete-all.
- src/family/sync.ts:
  - stable UUIDs, updated_at, device_id;
  - tombstones (a deleted member is never restored);
  - append-only log entries (none lost);
  - per-field last-write-wins with any conflict shown to the user;
  - visible sync status;
  - offline queue in IndexedDB.
  Tests: concurrent edits, delete against an offline edit, two devices, replay.
- RLS checked with at least 2 independent anonymous users (PGlite dry run now; Supabase after approval).
- src/nutrition/references.ts:
  - every reference has a TYPE (upper limit / recommended intake / estimated requirement / personal limit), plus
    source, version, applicability (age band, sex) and citation;
  - values verified from ICMR-NIN 2024 / RDA 2020 and WHO documents;
  - no adult values for children; "No reference set" when one is missing;
  - total, added and free sugars kept separate;
  - "Reference values, not medical advice".
- src/nutrition/familyStatus.ts: green < 50%, amber 50–100%, red > 100% ONLY for upper and personal limits; recommended
  intake shows "reached", never red; estimated requirement is neutral; a missing value makes the day "incomplete".
  Boundary tests.
- UI:
  - profiles: add, edit, delete with confirmation (only that member's data is deleted); avatar, age band, diet,
    allergens, health-note presets;
  - "Who is this for?" card for the current product;
  - a portion per member;
  - an explicit "Add to today" (scanning and the cart never log anything);
  - edit or delete log entries;
  - per-member dashboard: today's bars with icon, words and %, a 7-day strip, observations;
  - an explanation that the colours mean progress against a reference, not food quality.
- Family cart (planned shopping, kept separate from the log) and the weekly report (opt-in, date range, incomplete
  days marked, preview, explicit approval to share).
- Family and health data never goes to AI, the service worker or logs. Add a grep test for this.
- SCENARIOS rows for every flow listed under mandate §17-E, with tests.
- Safeguards (see the plan): S4 for every family route; S6 visual QA of Family; S7 a light usability round on Family;
  S8. The report states how each was met.

FINISH: the full gate → TRACEABILITY.md → commit → app/docs/PHASE-C-REPORT.md → update memory → short report.
```

### Prompt D: Act: Retail Connect, AI, Kannada, WhatsApp, Rahasya Connect
```
RAHASYA Final Build: PHASE D. Work in C:\dev\label-padho\app on branch final-build.

FIRST:
1. Read app/docs/FINAL-BUILD-PLAN.md (spec sections "Phase 7", "Phase 8", "Phase 7: Finish Rahasya Connect" and the
   Retail Connect checklist), PHASE-C-REPORT.md, ISSUES.md, SCENARIOS.md, src/retail/*, app/retail,
   components/RahasyaConnect.tsx, nutrition/rahasya.ts and lib/i18n.ts.
2. Load the claude-api skill before writing any AI code.
3. Record the baseline.

DO:
- Retail Connect, complete: every item in the plan's checklist (repeat scan increases the quantity, invalid or
  unknown items, manual price, remove and undo, a non-blocking queue, a partial total, the sugar and sodium source
  breakdown, consent unticked, Indian number validation and confirmation, a message and image preview, a store
  dashboard with a CSV of counts only, resets between bills, a refresh never keeps the customer's number).
- Safeguards S1, S2, S3, S5 (see the plan), each with tests:
  - S1: phone numbers only in memory, cleared on share, cancel, new bill and unload; never in the DB, logs,
    analytics or CSV (grep plus runtime test);
  - S2: bill and session IDs on every lookup, late or out-of-order responses discarded, pending / completed / failed
    states;
  - S3: store-internal codes accepted;
  - S5: prices only "entered by store", from a real price source, or "Price unavailable"; no invented prices,
    discounts or taxes.
  Re-run the S6 visual QA for Retail Connect and Rahasya Connect, and S8. The report states how each safeguard was
  met.
- docs/retail-scope.md: what works now and what needs a real POS.
- src/retail/billFacts.ts (deterministic, with fact IDs).
- POST /api/ai/bill-summary:
  - returns structured insights {kind, text_en, text_kn, fact_ids[]};
  - validation in order: Zod → fact IDs exist → the kind matches the cited facts (a deterministic check) → number
    guard → no claims beyond the facts;
  - unsupported insights are dropped; fewer than 2 left → a labelled deterministic template.
- A PNG summary card via next/og, shared through the Web Share API (no promise that WhatsApp opens directly), with a
  secure-link fallback.
- Migration 0004_share_links.sql: hashed 32-byte tokens, expiry, revocation, a server-only read route, no family
  data. PGlite dry run plus static SQL tests. DO NOT run it on Supabase.
- Kannada:
  - messages/kn.json and a language switch; numbers identical in both languages; marked "pending native review";
  - a Listen button using Sarvam TTS through a server route.
- WhatsApp voice assistant: /api/whatsapp/webhook on the Cloud API, with X-Hub-Signature-256, the 24-hour window, a
  per-number rate limit, Sarvam STT → intent → engine → Kannada text plus TTS reply, and no audio stored. Check the
  official Meta and Sarvam docs and capture fixtures first. Label it "Fixture-tested — not yet live" until it has
  been tested with real credentials (ask the user for the Sarvam key and the Meta test number and token).
- Rahasya Connect: evidence fields and photos (kept on the device); an AI complaint draft from confirmed facts plus
  the user's own text, passed through the guard and editable; copy, then the verified official FSSAI/FoSCoS URL; never
  "submitted".
- SCENARIOS rows and tests for all of the above, including AI timeout, invalid JSON, invented numbers, 429, bad
  signature, an expired or revoked token.

FINISH: the full gate → TRACEABILITY.md → commit → app/docs/PHASE-D-REPORT.md → update memory → short report.
```

### Prompt E: Mobile app, go-live, full regression
```
RAHASYA Final Build: PHASE E (mobile app, go-live, full regression, final report). Work in C:\dev\label-padho\app on
branch final-build.

FIRST:
1. Read app/docs/FINAL-BUILD-PLAN.md (spec sections "Phase 9" and "Phase 10"), PHASE-D-REPORT.md, ISSUES.md and
   SCENARIOS.md.
2. Record the baseline.

DO:
- Mobile architecture audit: the exact Next and Capacitor versions; every dynamic route, request-dependent Route
  Handler, Server Action, cookie or headers() use, and server-only import; what stays on the server and what moves to
  the client.
- Write docs/mobile-architecture.md.
- Bundled webDir (NO remote server.url): use static export behind a MOBILE_BUILD flag only if it breaks nothing;
  otherwise use the best supported alternative, documented.
- Screens call the secured remote APIs through NEXT_PUBLIC_API_BASE. S4 applies: CORS is NOT authentication. Every
  request carries the Supabase anonymous JWT, verified on the server, with RLS and ownership checks, Zod validation
  and rate limits. Test requests with no token, a forged token, and another user's resource; all must be refused.
- The web build and the mobile build must each pass on their own.
- Plugins: an ML Kit barcode plugin (check maintenance and Capacitor compatibility, pin the versions), Camera, Share,
  Haptics, Splash, Status bar, local notifications (opt-in). Keep the zxing-wasm, typed-barcode and photo fallbacks.
- Build an Android APK and give the user exact steps to install it and test it on a real phone. Prepare iOS (it needs
  a Mac).
- Catalogue: import the team's double-transcribed sheets through the existing src/catalogue tooling, with provenance
  per field and an honest coverage counter.
- Security: RLS with several users, secret scan of the web and mobile bundles, webhook signature, uploads, rate
  limits, and a grep proving no family or health data reaches logs, AI payloads or the service worker.
- APPROVAL GATES (ask the user, one at a time, and run nothing without a yes):
  1. migrations 0002 → 0003 → 0004 with the P1/P2 checks;
  2. Vercel production deploy (then add the Turnstile hostname);
  3. merging final-build into main.
- After approval: live tests against the real services (photo → AI, OFF, AI summary, Sarvam, WhatsApp). An item is
  live only when it is tested live.
- Full regression:
  - every SCENARIOS.md row passes, or is blocked with its reason;
  - Playwright at 360/412/1366 px;
  - 10× repeated runs and injected failures;
  - offline with all /api calls blocked;
  - a rehearsal on a real phone with 0 console errors.
- Final S6 visual QA: screenshots of Scan, Compare, Family, Saved, Retail Connect and Rahasya Connect at 360, 412
  and 1366 px (typography, whitespace, consistency, loading, errors, axe and keyboard). Fix the findings.
- S7 usability: give the user a short task sheet for team members who didn't build it. Record the confusing moments
  in docs/USABILITY.md, then fix them.
- S1 re-check: no phone numbers anywhere persistent.
- S8: the app is not complete until every critical journey passes its functional test.
- Update GUIDE.md and DEMO.md with the 13-step demo journey.

FINISH: the full gate → TRACEABILITY.md → commit → app/docs/FINAL-REPORT.md in exactly these groups: working live /
fixture-tested / waiting on credentials / waiting on real-device tests / needing an external integration / known
limitations. Never claim zero defects. Update memory, then give a short report.
```

---

## Information architecture: 5 core features (bottom navigation), everything else inside

| Tab | Core feature | What's inside it (shown only in context) |
|---|---|---|
| **Scan** (home) | Understand a product | <ul><li>Finding it: barcode, label photo, search, recently checked</li><li>Quick View: portion chips, one plain sentence, sugar in teaspoons (≈)</li><li>Details, collapsed: allergen and diet alerts, ingredient decoder, label-claim check, calculation and source trail, data-sanity flags, Kannada "Listen"</li></ul> |
| **Compare** | Choose better | <ul><li>Suggested alternatives, with a "Why this?" panel</li><li>Compare two products (A/B slots from any input)</li><li>Recent comparisons</li><li>View for a chosen family member</li></ul> |
| **Family** | Protect your family | <ul><li>Member profiles</li><li>"Who is this for?" card for the current product</li><li>Daily log and dashboard (bars against each member's own limit)</li><li>Weekly report (opt-in)</li><li>Family cart (planned shopping)</li></ul> |
| **Saved** | Remember | <ul><li>Saved products (work offline)</li><li>History</li><li>Shared links (revocable)</li></ul> |
| **More** | Act | <ul><li>Bill summary for shops (Retail Connect)</li><li>Rahasya Connect (report a concern)</li><li>Language: English / ಕನ್ನಡ</li><li>WhatsApp assistant</li><li>Privacy and data (export, delete)</li><li>About and sources</li></ul> |

Each screen follows one order:
1. One result.
2. One plain sentence.
3. One next action.
4. Details collapsed underneath.

There are no feature tours and no badge noise.

---

## Fixed rules (from the existing code, the mandate and the corrections)
- **AI never does arithmetic.** All numbers come from the engine (`src/nutrition/engine.ts`, Decimal.js).
- **AI text carries no numbers of its own.** A **number guard** rejects any figure that isn't in the facts passed in, and falls back to a template, which is labelled as a template.
- **Missing values:** a missing value is never 0.
- **Provenance:** every value keeps its source, retrieval date and the result of its validation.
- **Data never sent to AI:**
  - family names or health information;
  - customer data.
- **Places family health information never goes:**
  - service-worker caches;
  - diagnostic logs;
  - public share links.
- **Nothing is sent automatically.** The user always presses Send.
- **No "FSSAI verified", "safe", "healthier" or "violation" wording.**
  - Use "Worth checking".
  - Never claim a food is allergy-safe or Jain-compliant.
  - Never force an overall winner.
- **Green, amber and red appear only in Family Lens.** There they mean progress against the member's own configured reference, not food quality or medical risk, and the screen says so. The colour always comes with an icon, words and a percentage.
- **No live claim without a live test.** Nothing is called "live" or "complete" until it has been tested against the real external service. Features that only run on fixtures say so.

---

## Phase 0: Baseline and issue register
- Record the baseline: the test, lint and build numbers, and the **performance baselines**.
  - Cold and warm compare latency (11.4 s cold and 2.4 s cached, measured earlier).
  - Barcode lookup time.
  - Quick View time to interactive on emulated mid-range Android.
- `app/ISSUES.md`: classify every feature as working, partial, UI only, broken, unreliable or insecure, and add each known flaw:

  | Flaw | Where it's fixed |
  |---|---|
  | iOS barcode | Phase 2 / Phase 9 |
  | Glucon-D 0 g sugar accepted | Phase 2 |
  | Compare gives no reason | Phase 4 |
  | Cold compare is slow | Phase 4 |
  | Dairy Milk has no name | Phase 2 |
  | Search catalogue is empty | Phase 10 |
  | Family Lens only partial | Phase 5 |
  | Saved items are identifiers only | Phase 6 |
  | Bill summary is plain text | Phase 7 |
  | Kannada removed | Phase 8 |
  | Migrations not run, live photo untested | Phase 10 |
  | Fixture names leaking into live mode | Phase 1 |

### Phase 0 also covers: reproducing the scan errors seen in front of the judges, then a feature-by-feature check
- **Reproduce the on-stage errors first**, on a real phone, on both the production build and a dev build with the console captured. Suspects to rule in or out with evidence:
  - camera permission and HTTPS;
  - `BarcodeDetector` missing;
  - the Turnstile hostname not allowlisted;
  - extraction keys missing on the deployed host;
  - Open Food Facts 429/503;
  - per-IP limiter failing closed;
  - duplicate scans while a lookup is still running;
  - the camera not released on navigation;
  - an unhandled rejection in `BarcodeScreen` or `ScanScreen`.

  For each one: find the root cause, fix it, add a regression test, and log it in ISSUES.md. No error may reach the user as a raw message; every failure gets a plain explanation and a next step (retry, type the barcode, photograph the label).
- **Scenario matrix** `app/tests/SCENARIOS.md`: every button and journey on every screen (Scan, Compare, Family, Saved, More / Retail / Rahasya Connect) is listed with:
  - the happy path;
  - empty, invalid and duplicate input;
  - unknown product;
  - missing values;
  - slow network, offline, 429, 503, timeout;
  - permission denied;
  - back and refresh mid-flow;
  - very long names;
  - 360 px and keyboard-only use.

  Each row is mapped to a unit, integration or Playwright test. Every phase adds its rows, and a row isn't "done" until its test passes. No button may lack an action, and no flow may be left half-finished; a row that can't be finished is reported as such.
- **Repeated-run robustness:** each core E2E journey runs **10× in a row** against the production build, plus with a randomised network delay of up to 3 s and injected failures, to catch flaky or racy behaviour before a demo.

## Phase 1: Design system and full light redesign (smooth, not busy)
- **Tokens:** rewrite `@theme` in `src/app/globals.css`. Screens already use the token names, so this one change reskins everything; then rename the tokens by meaning.

  | Token | Value | Use |
  |---|---|---|
  | `bg` | ivory `#FBF8F1` | Page background |
  | `surface` | `#FFFFFF` | Cards and panels |
  | `ink` | charcoal `#1E2421` | Text |
  | `line` | `#E7E1D6` | Borders |
  | `primary` | leaf green `#1F7A4D` | Main actions |
  | `accent` | saffron `#F28C28` | Highlights only, used sparingly |
  | `ok`, `caution`, `over` | — | Family Lens only |
  | `info` | — | Information notes |

  Remove the glows, glass, noise and heavy ink borders. Use soft shadows and 1px lines instead. Contrast is at least 4.5:1.
- **Components** in `src/components/ui.tsx`:
  - BottomNav (5 tabs);
  - Button variants, Card, Input;
  - spring bottom Sheet with drag-to-dismiss;
  - accessible Dialog (confirm before delete);
  - StatusPill, EmptyState, Skeleton, ErrorState, Toast.
- **Motion**, used only where it helps understanding:
  - View Transitions for page and shared-element moves;
  - skeletons sized to the real content;
  - numbers count up and bars grow (GSAP, already installed);
  - optimistic updates **with rollback**.

  It honours `prefers-reduced-motion` and uses transforms only. I'll use the `impeccable` and `emil-design-eng` skills, then one finish review.
- **Every screen restyled** with the information architecture above, and technical detail moved into the expanders (`LensRowView`, `TrustPanel`).
- **DESIGN.md:** rewrite it.
- **Check:** 360 px, 412 px and 1366 px, with no overflow.

## Phase 2: Trust hardening and scanning reliability
- **Sanity checks:** `src/nutrition/sanity.ts`.
  - **Energy check.** Treat energy ≈ 4·carbs + 4·protein + 9·fat as an *approximate* check only. Where the data allows, account for fibre (2 kcal/g), polyols, alcohol and organic acids. Tolerance is set by the label rounding rules.
  - **Hard checks:** sugars ≤ carbs, saturated fat ≤ fat, and any value per 100 g within what is physically possible.
  - **Result states:** `consistent`, `suspicious` (with a reason) or `insufficient_data`. Suspicious records are **flagged, not rejected**: the value is shown with "Looks inconsistent — check the packet", and the record is **never ranked as trustworthy** in Compare. Original values and outcomes are kept.
  - **Glucon-D regression test.** It runs on the real captured community record: a glucose-based drink listed with 0 g sugars, where the carbohydrate and energy figures imply mostly sugars. Expected result: `suspicious` (sugar declared as 0 while carbohydrate ≈ energy/4), so it is left out of the "less sugar" ranking and the reason is shown. The test is documented in TRACEABILITY.md.
  - A legitimate case must pass: a high-fibre biscuit and a sugar-free product with polyols must not be flagged.
- **Barcode on the web:** add a `zxing-wasm` fallback where `BarcodeDetector` is missing (iOS Safari, older phones). Typing the barcode and photographing the label stay available on every screen.
- **Products without a name:** "Name not in record". A name the user adds is stored on the device and labelled "added by you".

## Phase 3: Label intelligence (inside Scan → Details)

**Allergen and diet alerts.** Each allergen or diet rule gets one of four states:
- Declared present
- Declared may contain
- Not found in the available ingredient information
- Insufficient information

The app never says "safe". Veg/Jain gets the same four-state treatment, and "Jain-compliant" is never claimed. The member's allergens come from the device-held profile, and the matching runs on the device.

**Ingredient decoder.** Versioned reference files in `src/data/refs/`:
- the FSSAI additive schedule;
- Codex INS identifiers;
- the sugar-alias mapping.

Each file carries its version, source URL and retrieval date. Every ingredient gets a plain function line ("thickener", "sweetener"), with no harm claims. A "sugar names in ingredients" count is shown.

**Teaspoons (≈).** Total sugars ÷ 4 g, labelled *approximate* and *total sugar*. If added sugar is declared, it is shown separately.

**Label-claim check.** I'll verify each threshold first against the exact clause in FSSAI (Labelling & Display) Regulations 2020, Advertising & Claims Regulations 2018 and their amendments, and cite the clause. A mismatch shows "Worth checking" and the cited rule, with an optional Rahasya Connect draft. If a threshold can't be verified, that claim type isn't shipped.

## Phase 4: Compare, the reliable version
**A. "Why this?" panel** on `VersusCard` and `CommunityCompare`, built from real pipeline data:
- Source: Open Food Facts India-tagged records, with the retrieval date and freshness.
- Rules: same exact category; per 100 g against per 100 g only (or per 100 ml against per 100 ml).
- The goal direction, and that the same product in another pack is excluded.
- The **actual** matching, fetched, evaluated and eligible counts.
- The rank reason, the trade-offs, and source reliability. Suspicious records are excluded and counted.
- Fixture names are never shown in live mode.

**B. Compare two products** at `/compare`:
- Slots A and B, each filled from barcode, photo, search, recent or saved, with a preview and a replace action.
- The existing `BarcodeScreen` and `ScanScreen` flows are refactored to *return* a product.
- `src/nutrition/compareTwo.ts`:
  - compatible categories and bases only;
  - normalised through the engine;
  - one deterministic sentence per nutrient;
  - "can't compare" when a value is missing on either side;
  - allergen differences;
  - **no overall winner**.
- Recent comparisons are kept on the device. An optional view shows both products for a chosen family member's portion.

**C. Performance:**
- Prefetch alternatives while Quick View is open.
- A bounded cache with freshness: the DB `external_product_cache` from 0003, with a TTL and invalidation based on OFF `last_modified`.
- Loading shows the **real stages** ("Finding products in this category…", "Checking 34 records…"). There are no fake percentages.
- Cold and warm latency measured before and after.

## Phase 5: Family Lens (first judge requirement)

**Data ownership spec** `docs/family-data.md`, written first:

| Data | Where it lives | Why |
|---|---|---|
| Profiles: name, age band, avatar, diet, allergens, health notes | **On the device** (IndexedDB) | Health information stays local; works offline |
| Optional server copy of profiles | Supabase `profiles` / `user_targets` | Uses the existing anonymous auth and RLS. Needs migration 0002 |
| Daily log | On the device first; optional sync to `log_entries` (0002) | Only explicit "Add to today" entries |
| Consents | `consents` (existing self-consent attestation in `family.ts`) | Audit of who agreed |
| Family cart (planned shopping) | On the device, kept separate from the log | Shopping never changes the log |

**Sync model:** `src/family/sync.ts`.
- **Record IDs:** stable client-generated UUIDs, plus an `updated_at` timestamp and a `device_id` on every record.
- **Deletes:** a delete writes a **tombstone** (`deleted_at`). Tombstones win over any older edit, so a deleted member is never restored.
- **Daily log:** entries are append-only with their own IDs, so offline additions from two devices merge and none are lost. Editing an entry is last-write-wins on that entry only.
- **Profile edits:** last-write-wins per field, and a conflict is shown to the user, not silently dropped.
- **Sync status:** every record and the screen show one of **Saved on this device / Syncing / Synced / Sync failed: retry**.
- **Offline edits:** queued safely in IndexedDB.
- **Tests:** concurrent edits, delete against an offline edit, two devices adding log entries, a replayed sync.

The spec also covers:
- the sync model above;
- offline behaviour;
- consent;
- user isolation (RLS);
- **export** (JSON) and **delete-all** (on the device and the server).

RLS is verified with **at least two independent anonymous users**, each trying to read and write the other's data, in the PGlite dry run and on Supabase after approval.

**References** in `src/nutrition/references.ts` are cited per age band:
- ICMR-NIN 2024 Dietary Guidelines and the 2020 RDA/EAR;
- WHO sugars and sodium guidelines.

Each value records its source, page and version. Children never get adult values; if no reference exists for a band, the app says "No reference set" and asks the user to enter one. Total, added and free sugars are separate references and separate bars: a total-sugar label value is never compared against a free-sugar limit. A health-note preset only *suggests* a cited figure or asks for "a limit your doctor gave you". The screen states: "Reference values, not medical advice."

**Reference types.** Every reference records its **type**, its source, the publication version, who it applies to (age band and sex) and a citation. The four types behave differently:

| Type | Example | Display |
|---|---|---|
| **Upper limit** | WHO free sugars, sodium | Green / amber / red; "over your limit" is possible |
| **Recommended intake** | Protein RDA | A progress bar toward the target. Reaching 100% means "reached", **never** "exceeded" or red |
| **Estimated requirement** | Energy EER | A neutral progress bar with a "≈" label. No red |
| **Personal limit** | A limit set by the user or their doctor | Treated as an upper limit, labelled "Your limit" |

**Status logic:** `src/nutrition/familyStatus.ts`.
- For **upper-limit and personal-limit references only**: green under 50%, amber from 50% to 100%, red over 100%.
- If a nutrient is missing, the day is "incomplete" and is never coloured from partial data alone.
- Boundary tests: 49.9%, 50%, 100%, 100.1%, missing, child band, no reference.

**UI:**
- profiles: add, edit, delete with confirmation (deletes only that member's data);
- the "Who is this for?" card;
- different portions per member;
- an explicit **Add to today** (scanning and the cart never count as eating);
- edit or delete log entries;
- a per-member dashboard with today's bars and a 7-day strip;
- plain observations.

## Phase 6: Saved, history, offline, PWA
- **IndexedDB snapshots:** identity, nutrition, provenance, sanity result, `retrievedAt` and the date saved.
  - `/saved` lets the user open, remove or clear all, shows a stale label, and works offline.
  - Existing localStorage recents are migrated once, keeping the tamper checks from `lib/recents.ts`.
- **PWA:** a manifest and a service worker that caches **only** the app shell and public static assets. It never caches API responses, family data or health information.

## Phase 7: Bill → AI analysis → visual summary (second judge requirement)
- **Facts:** `src/retail/billFacts.ts` builds deterministic facts. Bill totals cover only items with known values, and are labelled partial.
- **AI summary:** `POST /api/ai/bill-summary` sends only those facts, each with a **fact ID** (for example `f12: Boost, sugars per pack`).
  - The AI returns **structured insight objects**: `{kind, text_en, text_kn, fact_ids[]}`, where `kind` is one of a fixed set (top_sugar_source, sodium_heavy_item, missing_data, ...).
  - **Validation**, in order:
    1. Zod schema.
    2. Every `fact_id` exists.
    3. The `kind` matches what the cited facts actually show. The check is deterministic, for example "top sugar source" must name the item with the highest sugar value.
    4. The number guard.
    5. No item names or claims beyond the cited facts.
  - **Any unsupported insight is dropped.** If fewer than 2 insights survive, the whole summary uses the **deterministic template** and says so.
  - I'll read the `claude-api` skill before writing this route.
- **PNG summary card:** made with `next/og`, a bar chart per item.
  - Shared through the Web Share API or the Capacitor Share sheet. The app **does not promise WhatsApp opens directly**; the user picks it.
  - Fallback: a secure link.
- **Secure links:** migration `0004_share_links.sql`.
  - 32-byte tokens stored hashed, with an expiry, and revocable from Saved.
  - Read through a server route only. Family information is never included.
  - Dry run on PGlite plus static SQL tests, as for 0002/0003.
- **Consent, number confirmation and pressing Send by hand stay unchanged.**
- **Retail Connect, complete end to end** (`src/retail/*`, `app/retail`). Each item works and is tested:
  - **Billing counter:**
    - scanning the same item twice increases the quantity, with no duplicate line;
    - an invalid barcode is caught by the check digit;
    - an unknown item can be named and priced by hand, and is labelled;
    - remove item and undo;
    - the lookup queue never blocks checkout;
    - prices are kept to two decimals and the total is marked partial where needed.
  - **Grocery nutrition summary:**
    - per item, values per 100 g and per pack;
    - "Where most of the sugar and sodium comes from", computed from the engine facts;
    - missing data shown, and suspicious records flagged (Phase 2 sanity check);
    - the AI insights, which have their own fallback.
  - **Customer hand-off:**
    - consent box unticked by default;
    - prices optional;
    - Indian mobile numbers validated, then the "Yes, this is my number" confirmation;
    - a preview of the exact message and image before anything is shared;
    - shared by secure link or PNG.
  - **Store dashboard:**
    - bills, items identified, items needing a check, summaries shared;
    - a CSV export of non-personal counts;
    - no customer numbers stored.
  - **Sessions and reset:** a new bill clears customer data; a refresh in the middle of a bill keeps the bill but never the customer's number.

  Every one of these scenarios is a row in SCENARIOS.md with its own test.
- **Retail scope** is written down in `docs/retail-scope.md`:
  - **works:** simulated billing using real OFF records, plus the recorded fixtures;
  - **needs a POS integration:** live store connection, real prices, real transactions.

  The app never claims a live POS connection.

## Phase 8: Kannada and the voice assistant (fourth judge requirement)
- **App strings:** `messages/kn.json` via `lib/i18n.ts`, with a language switch. Numbers and units are identical in both languages. The strings are marked "pending native review" until a native speaker checks them.
- **Listen button:** Sarvam AI Kannada text-to-speech, called through a server route. It reads the deterministic explanation only.
- **WhatsApp voice assistant:** `POST /api/whatsapp/webhook` on the WhatsApp Cloud API.
  - **Checks:** `X-Hub-Signature-256` verification, a per-number rate limit, the 24-hour reply window respected, and no audio stored.
  - **Steps:**
    1. A user sends a voice note.
    2. Sarvam speech-to-text transcribes it.
    3. An intent parser picks one of three things: look up a product, what's in a portion, compare two.
    4. The existing engine does the work.
    5. The reply is Kannada text plus a Sarvam text-to-speech voice note.

  Before coding I'll check the official Meta and Sarvam docs and capture real fixtures. **Until real credentials are tested, it is labelled "Fixture-tested — not yet live".**

## Phase 9: Mobile app (Capacitor, production architecture)
- **Audit before writing any code:**
  - record the exact Next.js (16.5.0) and Capacitor versions;
  - list **every** dynamic route, Route Handler that depends on the request, Server Action, cookie or `headers()` use, and `server-only` import (`lib/server.ts`, `lib/claude.ts`, `lib/gemini.ts`, `lib/off/*`, ...);
  - decide each one: it stays on the server API, or it becomes client-side.
- **If static export would break existing features, don't force it.** Use the next best supported option and record the decision with its reasons in `docs/mobile-architecture.md`.
- **Two separate builds:** the web production build and the mobile build each build and test on their own, sharing one UI and business-logic codebase. Packaging isn't complete until **both** pass.
- **Packaging.** A proper **bundled web asset build** with `webDir`; **no remote `server.url`** in production.
  - I'll verify compatibility in Next 16 itself (`node_modules/next/dist/docs`, as AGENTS.md requires).
  - The likely approach: a `MOBILE_BUILD` flag turns on `output: "export"` for the client screens. In that build the screens call the **secured remote APIs** on Vercel through `NEXT_PUBLIC_API_BASE`, with a CORS allowlist for the Capacitor origins, using the existing anonymous auth and rate limits.
  - The API routes stay deployed on the web only.
  - If a screen relies on server rendering, it is converted to load its data on the client.
- **Barcode plugin:** chosen after checking real ML Kit support, Capacitor version compatibility and maintenance (candidate: `@capacitor-mlkit/barcode-scanning`). **Pin exact versions.** It is confirmed on a device before being called done. `zxing-wasm`, typing the barcode and the label photo all remain as fallbacks.
- **Other plugins:** Camera, Share, Haptics, Splash, Status bar, and local notifications (weekly report, opt-in).
- **Builds:**
  - **Android:** build an APK and test it on a real phone.
  - **iOS:** prepare the project; building it needs a Mac or a cloud build.
  - Test on a real iPhone in Safari for the web path.

## Phase 10: Go-live, catalogue, security, full regression, release
- **Approval gates:**
  1. migrations 0002 → 0003 → 0004, with the P1/P2 checks;
  2. Vercel production deploy;
  3. merging `round2-demo` into `main`.
- **Catalogue:**
  - double transcription by two people, reconciled independently with the existing sheet tooling in `src/catalogue`;
  - provenance stored per field;
  - a coverage counter shown honestly ("N checked products; not every Indian packaged food");
  - label scanning stays as the fallback.
- **Live tests:**
  - live photo → AI test with real label photos;
  - the AI summary, Sarvam and WhatsApp tested against the real services before anything is called live.
- **Security:**
  - RLS with several users;
  - secret scan of `.next/static` and the mobile bundle;
  - webhook signature;
  - upload validation;
  - rate limits;
  - a grep confirming no family or health fields appear in logs, AI payloads or the service worker.
- **Full regression:** Playwright E2E at 360 px and 412 px plus desktop, covering every journey in mandate §17, with offline runs (all `/api` blocked).
- **Docs:** update `GUIDE.md` and `DEMO.md` with the 13-step demo.

## Optional additions (only after the judges' requirements are reliable)
- Family cart, with its effect on members' limits. It is **planned shopping only**: it never touches the log, and purchases are kept separate.
- Weekly family report, with these rules:
  - opt-in only;
  - the date range is shown;
  - incomplete days are marked;
  - it is previewed first;
  - nothing is shared until the user approves.

## What I need from you or the team (each is needed only by its phase)
- AI key (Gemini or Anthropic) — Phase 7
- Sarvam API key — Phase 8
- Meta WhatsApp Cloud API test number and token — Phase 8
- Vercel login and approval to deploy — Phase 10
- Approval to run migrations — Phase 10
- 4–6 double-transcribed packs — Phase 10
- Real label photos — Phase 10
- A Kannada native-speaker reviewer — Phase 8
- A real Android phone and iPhone, and a Mac for the iOS build — Phase 9

## Verification and final report
- **Every phase:** baseline before; after: `npm run typecheck && npm test && npm run lint && npm run build`, the relevant integration and E2E tests, and the secret scan. Numbers go in TRACEABILITY.md.
- **New pure modules get unit tests:** `sanity`, `compareTwo`, `familyStatus`, `references`, allergen states, `billFacts`, the number guard, token hashing, and the claim thresholds.
- **E2E demo journey:**
  1. scan, then portion and teaspoons;
  2. allergen alert;
  3. alternatives with "Why this?";
  4. a second product, then compare A/B;
  5. Family: "Who is this for?", then Add to today, then the dashboard bars;
  6. save, then reopen offline;
  7. Kannada Listen;
  8. bill, then the AI card, then share preview;
  9. Rahasya Connect draft.

  Then the same journey with all APIs blocked.
- **Release gate:**
  - every row in SCENARIOS.md is passing, or reported as blocked with its reason;
  - the 10× repeated-run and injected-failure suites are green;
  - a rehearsal on a real phone shows no console errors.
- **The final report** lists six groups separately:
  - fully working live;
  - fixture-tested;
  - waiting on credentials;
  - waiting on real-device tests;
  - needing an external integration;
  - known limitations.

  It won't claim zero defects.
