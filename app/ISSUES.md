# RAHASYA — Issue register (Phase A, 2026-12-06)

Status words: **working** · **partial** · **UI-only** · **broken** · **unreliable** · **insecure**. "Fixed in A" means fixed and covered by a test on `final-build`.

## Features
| Feature | Status | Notes |
|---|---|---|
| Barcode lookup (catalogue + OFF, multi-source discovery) | working | `src/products/productDiscovery.ts`; parallel sources, timeouts, alternate GTIN forms, failures never shown as "not found" |
| Camera barcode reading | partial | Native BarcodeDetector + zxing-wasm fallback (self-hosted). **Needs a real iPhone/Android check** |
| Label photo → AI extraction | partial | Code + fixtures tested; **live photo never tested** (no label photos, Turnstile host) |
| Manual entry | working | Now offered on every attempt; device-only record when not signed in |
| Search | partial | Works; **catalogue is empty** in live mode (Phase 10/E) |
| Quick View | working | Sanity flag, "Name not in record" + user name, portions |
| Compare (alternatives) | partial | Works; **no "Why this?" panel**; broad OFF categories give odd matches (Boost → Gits Khatta Dhokla) — Phase B |
| Family Lens | partial | Product-centred only; profiles/log/dashboard are Phase C |
| Saved | working | IndexedDB snapshots, offline reopen, clear all; PWA shell (Phase B) |
| Retail Connect | working (simulated) | Checklist + S1/S2/S3/S5 tested (Phase D); not a real POS — `docs/retail-scope.md` |
| Rahasya Connect | working (AI fixture-tested) | Evidence photos on device, guarded draft (template fallback), copy, official portal; live AI call not made |
| Kannada | broken/removed | Phase D |

## Known flaws
| Flaw | Where fixed | State |
|---|---|---|
| On-stage: public lookups failed closed (503) when the shared limiter was unreachable | A | **Fixed** — per-instance fallback limiter (`lib/server.ts`) |
| On-stage: no camera reading on iOS Safari / Windows Chrome (no BarcodeDetector) | A / E | **Fixed in code** (zxing-wasm); device test pending |
| On-stage: photo button dead with no explanation when Turnstile host isn't allowlisted | A | **Fixed** — plain message + manual entry |
| On-stage: unhandled rejections in ScanScreen (correct/confirm/column/manual save) | A | **Fixed** — guarded, plain message |
| Duplicate scans while a lookup runs; camera not released when leaving mid-permission | A | **Fixed** (E2E SC-11) |
| "Not found" was a dead end | A | **Fixed** — recovery flow (E2E SC-05/06/08) |
| Wrong-check-digit vs shop codes | A | **Fixed** — S3 symbology, store codes accepted |
| Glucon-D 0 g sugar accepted | A | **Fixed** — SANITY_V1 flags + excluded from ranking |
| Dairy Milk has no name | A | **Fixed** — "Name not in record" + "added by you" |
| Fixture names leaking into live mode | A | Checked: fixtures only render in sample mode (labelled); E2E SC-02 guards it |
| Compare gives no reason / cold compare slow | B | Open |
| Saved items are identifiers only | B | **Fixed** (snapshots, SV-02, PWA-02) |
| Family Lens only partial | C | Open |
| Bill summary is plain text | D | **Fixed** (insights + PNG card + private link API; link needs migration 0004) |
| Kannada removed | D | Open |
| Search catalogue empty; migrations not run; live photo untested | E | Open (needs approval / data) |
| Deploy host: service-role key, `fn_hit_ip`, Turnstile hostname, extraction keys | E | **Not reproducible locally** (all work here); check on Vercel at go-live |
| OFF base URL defaults to staging (`world.openfoodfacts.net`) | E | Staging returns real India data; set production explicitly at go-live |
| Bottom navigation covered sheet buttons on phones (sheet inside the page stacking context) | D | **Fixed** — Sheet portalled to `<body>` (E2E RC-01) |
| Retail status chip overlapped quantity buttons at 360 px | D | **Fixed** (visual QA) |
