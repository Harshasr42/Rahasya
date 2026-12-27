# Scenario matrix (Phase A — short version; each phase adds rows)

E2E = `tests/e2e/*.spec.ts` (Playwright, production build, 360 / 412 / 1366 px). Unit = vitest.

| ID | Screen | Scenario | Test | Status |
|---|---|---|---|---|
| SC-01 | Scan | Sample barcode → Quick View → change portion | E2E journeys | Pass |
| SC-02 | Scan | Live barcode → Quick View, community label, no fixture names | E2E journeys | Pass |
| SC-03 | Scan | No name in record → add name → "added by you", survives reload | E2E + unit `userNames.test.ts` | Pass |
| SC-04 | Scan | Glucon-D → "Looks inconsistent — check the packet" | E2E + unit `sanity.test.ts` | Pass |
| SC-05 | Scan | Unknown barcode → recovery; photo link keeps barcode | E2E | Pass |
| SC-06 | Scan | Recovery → type values by hand | E2E | Pass |
| SC-07 | Scan | Wrong check digit → plain message, no request | E2E + unit `barcode.test.ts` | Pass |
| SC-08 | Scan | Shop code (20–29) accepted → recovery explains | E2E + unit | Pass |
| SC-09 | Scan | 429 / 503 / offline → plain message → Try again works | E2E (×3) | Pass |
| SC-10 | Scan | Slow lookup → Cancel; typed code kept | E2E | Pass |
| SC-11 | Scan | Duplicate submit → one request | E2E | Pass |
| SC-12 | Scan | No camera API → plain message; typing works | E2E | Pass |
| SC-13 | Scan | Camera permission denied → plain message | E2E | Pass |
| DS-01..14 | Discovery | Found / other source / alternates / none / source down / timeout / not configured / bad digit / store code | unit `productDiscovery.test.ts` | Pass |
| CP-01 | Compare | Alternatives with trade-offs, no winner wording | E2E | Pass |
| CP-02 | Compare | No product → empty state → Scan | E2E | Pass |
| FM-01 | Family | Empty state; with product → Family Lens | E2E | Pass |
| SV-01 | Saved | Save → listed → remove | E2E | Pass |
| NAV-01 | All | Each tab opens, aria-current | E2E | Pass |
| NAV-02 | More | Only working destinations | E2E | Pass |
| KB-01 | Scan | Keyboard only to Scan barcode | E2E | Pass |
| LN-01 | Scan | Very long name, no overflow | E2E | Pass |
| VQ-* | All | Screenshots + axe (serious/critical = 0) + no overflow, 13 screens × 3 widths | E2E `visual.spec.ts` | Pass |
| R-1..10 | Scan | 10× live scan with ≤3 s delay; injected 429/503/offline then retry; recovery | E2E `repeat.spec.ts` | Pass (30/30) |
| — | Photo | Live label photo → AI | — | **Blocked**: no label photos / Turnstile host |
| — | Retail, Rahasya Connect | Full matrices | — | Phase D |
| SV-02 | Saved | Saved live product → new page, all /api blocked → reopens from IndexedDB snapshot, "Saved copy from" | E2E `@saved` | Pass |
| SV-03 | Saved | Clear all → starred and snapshots gone, history stays | E2E `@saved` | Pass |
| SV-04 | Saved | Snapshot round trip, tamper rejected, delete/clear | unit `snapshots.test.ts` | Pass |
| LI-01 | Quick View | Teaspoons "≈ N tsp total sugar"; no ingredient list → "Not enough information" for every allergen; never "safe"/"Jain-compliant" | E2E `@intel` | Pass |
| LI-02 | Quick View | Decoder: sugar names counted; allergens "Not found in the available ingredient information" | E2E `@intel` | Pass |
| LI-03 | Engine | 4 allergen states, diet states, INS decoder, teaspoons | unit `labelIntel.test.ts` (24) | Pass |
| PWA-01 | App | Manifest standalone, 192/512 icons | E2E `@pwa` | Pass |
| PWA-02 | App | Network OFF → Saved page + saved product open; caches hold no /api | E2E `@pwa` | Pass |
| — | Label claims | Claim-threshold check | — | **Not shipped**: thresholds not yet verified clause-by-clause against FSSAI Claims 2018 |
| RT-03 | Retail | Remove → Undo | E2E `@retail` | Pass |
| RT-04 | Retail | New packet asks for price and name once; bad price refused; no payment while a price is missing (S5) | E2E + unit | Pass |
| RT-05 | Retail | S3 store-internal code 2001000000050 accepted, priced from item master | E2E + unit | Pass |
| RT-06 | Retail | S2 late answer for the previous bill never changes the next bill; out-of-order within a bill | E2E + unit | Pass |
| RT-07 | Retail | S1 consent unticked, invalid number, confirm, preview, wa.me opens, number cleared, never in storage; refresh keeps bill not number; CSV counts only | E2E + unit + static grep | Pass |
| RT-08 | Retail | Outside sample mode: no demo shop, items or prices | E2E `@retail` | Pass |
| RT-09 | Retail → customer page | Allergen late in the list or only in tags is found; weighed amounts agree; 200 items shared; no day limits; category-based staples; record source kept | unit `retail/phase1Fixes.test.ts` (13) | Pass |
| CN-01 | Retail counter | Gun scan into a price box adds the item; the box keeps its text | E2E `@retail` + unit `phase2Counter.test.ts` | Pass |
| CN-02 | Retail counter | Price for this bill only, and from now on | E2E `@retail` + unit `phase2Counter.test.ts` | Pass |
| CN-03 | Retail counter | Loose items by weight, amount and piece; round-off shown | E2E `@retail` + unit `phase2Counter.test.ts` | Pass |
| CN-04 | Retail counter | Hold, reload, resume | E2E `@retail` + unit `phase2Counter.test.ts` | Pass |
| CN-05 | Retail counter | Pay, next scan starts a new bill, Today adds up, edit counts only when paid again | E2E `@retail` + unit `phase2Counter.test.ts` | Pass |
| CN-06 | Retail counter | Nothing covers the bill; no tab bar | E2E `@retail` | Pass |
| CN-07 | Retail counter | Database from before Phase 2 keeps its prices | E2E `@retail` + unit `phase2Counter.test.ts` | Pass |
| CN-08 | Retail counter | Camera stays on; a packet held in view counts once (simulated camera) | E2E `@retail` + unit `phase2Counter.test.ts` | Pass |
| CN-09 | Retail counter | Counter opens and bills offline | E2E `@retail` + unit `phase2Counter.test.ts` | Pass |
| CN-10 | Retail counter | Cancel a paid bill: asks first, leaves the totals, stays listed; its edit copy can't bring it back | E2E `@retail` + unit `phase3Basket.test.ts` | Pass |
| RF-01 | Customer basket | Bill offline, pay, QR decoded from the screen, tap an allergen, save a member, share; no family data in any request | E2E `@retail` + unit | Pass |
| RF-02 | Customer basket | Busy says "Looking up"; second scan in the same tab; damaged and empty codes | E2E `@retail` + unit | Pass |
| RF-03 | Customer basket | Earlier private links open the same page | E2E `@retail` + unit | Pass |
| RF-04 | Customer basket | Expired link | E2E `@retail` | Pass |
| RF-05 | Customer basket | A dense QR (26 named items) decodes from the screen | E2E `@retail` | Pass |
| SL-01 | Share links | Token 32 B base64url, SHA-256 stored, malformed/unknown/expired/revoked → 404 | unit `shareTokens.test.ts` | Pass |
| SL-02 | Share links | S4: no token / forged token → 401; revoke owner-filtered; extra fields (phone) → 400 | unit `share-routes.test.ts` (Supabase mocked) | Pass |
| SL-03 | Share links | 0004 on PGlite: applies, re-runs, RLS, anon/authenticated denied, hash/expiry/personal-key checks, rollback | `supabase/checks/pglite-0004.mjs` 16/16 + static SQL tests | Pass (**not run on Supabase**) |
| RC-01 | Rahasya Connect | Photo stays on device (no upload), draft labelled + editable, copy, official portal, never "submitted" | E2E `@rahasya` (AI stubbed) | Pass |
| RC-02 | Rahasya Connect | AI draft guard: timeout / invalid JSON / invented number / submission wording → template; bad body 400 | unit `concern-route.test.ts`, `concernDraft.test.ts` | Pass |
| — | Rahasya Connect / bill AI | Live Gemini call | — | **Blocked**: needs your OK (cost) |
| DEMO-01 | All | 9-step judges' journey end to end, live screens, recorded fixtures behind /api, 0 console errors | E2E `@demo` ×3 widths | Pass |
| DEMO-02 | All | Same journey with every /api blocked (sample records) | E2E `@demo` ×3 widths | Pass |
