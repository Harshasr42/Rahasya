# Phase 1 Report — Product Entry (Barcode · Photo · Search)

## T0 — Baseline (no source changes)

Branch `final-build` @ `e147a70`, clean working tree at start. Node v22.23.5. Windows 11.

| Check | Command | Result |
|---|---|---|
| Typecheck | `npm run typecheck` | exit 0, no errors |
| Lint | `npm run lint` | exit 0, no output |
| Unit tests | `npm test` | exit 0 — 50 files, **580 tests passed** |
| Production build | `npm run build` | exit 0 |
| E2E journeys | `npx playwright test --grep @journey` | exit 0 — **81 passed** (m360, m412, d1366) |

Notes
- The earlier reported 580 unit tests now match a real run. Build and `@journey` E2E, previously unverified, pass.
- Only non-failing warning: Vitest notes `vitest.config.ts` uses ESM syntax in a CommonJS package (Vite `configLoader: 'native'` deprecation). Not touched.
- Not run at T0: `@visual`, `@repeat`, `@entry` (does not exist yet). They belong to the T9 gate.
- The existing camera E2E tests (SC-12, SC-13) use stubbed `getUserMedia`; they do not prove real hardware behaviour.

## Manual device checklist
Not started. All items remain unticked (see approved plan, section F).


## Progress after T0 (handoff — real results only)

Plan: `C:\Users\Harsha S R\.claude\plans\pasted-content-id-e553-rahasy-async-fountain-of-54861435-43dc-41d5-90c3-9ad2623aaa75.md` (Revision 3, approved). Nothing is committed.

### Checks run at handoff (after the last code change)
| Check | Result |
|---|---|
| `npm run typecheck` | exit 0 |
| `npm run lint` | exit 0 |
| Targeted Vitest (9 files: barcodeReader, useBarcodeCamera, entry, camera, photoSession, products, upload, barcode, search-route) | **140 passed**, 9 files |
| Full `npm test` | NOT re-run since T0 (T0: 580 passed) |
| Full `@journey` Playwright | NOT re-run since T0 (T0: 81 passed) |

Playwright runs made during implementation (production build each time): camera.spec 11 tests on m412 passed; `@entry|@verify|SC-` on all three projects: **146 passed, 1 failed** (SC-16, d1366 — see Known issues). `tests/e2e/entry.spec.ts` photo tests (PH-01…PH-08, 12 cases) passed on m412; search tests SE-01…SE-12 passed on m412 (SE-06 re-run after the message fix is inside the 146).

### T1 — reader and camera primitives (built, unit-verified)
`src/lib/barcodeReader.ts` rewritten: reader outcomes split into empty frame / exception / skip; `initReader`, `initBestReader` (zxing init awaited with `fireImmediately`); `nextReaderState` (fallback only on init failure or 3 consecutive exceptions); `confirmDetection` (same GTIN twice within 1.5 s); `openCamera` (insecure and no-mediaDevices checked before any request, `exact` rear camera, facing verified after open, no silent retry); `classifyCameraError` (uses Permissions API state). Tests: `src/lib/barcodeReader.test.ts` — 32 passed.

### T2 — shared camera hook (built; E2E verified with a stubbed camera only)
New `src/lib/useBarcodeCamera.ts` (watchdog 5 s, visibility/track-ended → paused, hint after 10 s, release on unmount) and `src/components/CameraStatus.tsx`. `BarcodeScreen.tsx` and `BarcodeScanSheet.tsx` both use the hook; neither calls `getUserMedia` directly. New messages `barcode.cam.*` in `en.json`; old blanket `noDetector`, `cameraDenied`, `insecure` removed. Tests: `useBarcodeCamera.test.ts` (4 passed); `tests/e2e/camera.spec.ts` + helper `tests/e2e/camera.ts` (SC-13/13b, 14–20); existing SC-12/SC-13 in `journeys.spec.ts` updated to the new wording. The stubbed camera proves page behaviour, NOT real hardware.

### T3 — entry contract (built, unit-verified; wiring partial)
`src/contracts/entry.ts` (re-exported from `contracts/index.ts`): `ProductEntryZ`, builders `buildBarcodeEntry/buildPhotoEntry/buildSearchEntry`, `normalizeQuery`. `AppData.entry` added. Wired in BarcodeScreen, ScanScreen, SearchScreen. `entry.test.ts` — 25 passed (incl. fast-check property test). Not done: no E2E for a barcode entry stored after a camera scan.

### T4 — photo capture (written; verified in SAMPLE mode only)
`src/lib/upload.ts` (+`inspectImageHeader`, `readHeifDimensions`, `MAX_DECODE_PIXELS` = 16.7 MP), `src/lib/camera.ts` (hard rejections before decode; warnings never block; serialised decode; bitmaps/canvases released), `src/lib/photoSession.ts` + `photoTypes.ts`, `src/components/PhotoSlots.tsx`, `ScanScreen.tsx` (3 slots, take/gallery inputs, preview, Retake/Use anyway/Remove, "Use these photos"). Unit: camera.test 14, upload.test 14, photoSession.test 5 — all passed. E2E `entry.spec.ts` PH-01…PH-08 passed. NOT verified: the LIVE path (real `/api/extract` upload, Turnstile, sign-in) — needs Supabase/Turnstile/provider config, no paid calls made. `verify.spec.ts` updated to the new flow (passed in the 146 run). No real-device test of any kind.

### T5 — search (written; verified with stubbed API)
`products.ts` (`searchCatalogue`: `hasMore`, 8 s timeout, `retry` flag, not-configured), `api/products/search/route.ts` (fetch 31, return 30, `hasMore`), `SearchScreen.tsx` (query-tagged results, Retry, Clear, Enter, arrow keys, honest `hasMore` notice, entry on pick). Unit: `products.test.ts` + `tests/search-route.test.ts` — 15 passed. E2E SE-01…SE-12 passed against stubbed responses; not run against a real catalogue.

### Known issues
- **SC-16 flaky on d1366**: failed once in the 3-project run (146 passed / 1 failed). Re-running `camera.spec.ts` on d1366 three times: 9/9 passed each time — NOT reproduced. Suspected cause: the test read the stopped-track counter immediately after navigation (race). I changed the 4 such assertions to `expect.poll(...)`; **that change has not been re-run**.
- Environment: Playwright run against a build made with `.env.local` present; whether live mode was configured in that build was not checked.
- Unused message keys remain (`scan.upload`); `docs` Kannada keys still missing.

### NOT done
- **T6** (switching between methods / offline E2E across screens).
- **T7** (camera switch) — only if device tests show a need.
- **T8** Kannada: 85 pre-existing missing keys plus ALL new Phase 1 keys (`barcode.cam.*`, `scan.slot*`, `scan.reject.*`, `search.*`, …) are English-only; no key-parity test yet.
- **T9** full gate: full `npm test`, full `@journey`, `@visual`, `REPEAT=10 @repeat`, `npm run build` after the final change, grep check that no component calls `getUserMedia`.
- **Manual device checklist**: nothing run; every item stays unticked.

### Decisions made
- Plan Revision 3 approved (exact rear camera + post-open verification; `NotAllowedError` worded by Permissions API state; 16.7 MP decode cap and HEIC header check; known/uncertain message table).
- Sample mode (`?fixture=`) now shows the same photo slots; "Use these photos" loads the recorded sample, labelled by a sample note, and sends nothing.
- `search.notConfigured` message added (the barcode `lookup.notConfigured` wording mentions "Photograph the label or search", wrong for search).
- `entry.ts` is a separate file under `src/contracts/` (re-exported), not inside `index.ts`.

## Final progress (T6, T8, T9)

### T8 — Kannada
141 Phase 1 keys (`barcode.*`, `scan.*`, `search.*`, `recovery.*`, `lookup.*`) added to `kn.json` (machine-drafted; **native-speaker review still required**). New parity test in `src/copy.test.ts` (no missing keys, same `{placeholders}`). Not covered: the other ~800 non-Phase-1 keys (home, family, retail, …) remain English-only.

### T6 — switching
`tests/e2e/switching.spec.ts` SW-01 (barcode → search → back → photo): camera released once, typed digits kept, no automatic re-open, photo screen makes no `getUserMedia` call. Offline per screen is already covered by SC-09 (barcode) and SE-11 (search). Scan-screen offline not tested (sample mode only). T7 skipped (no device evidence).

### T9 — gate (real results)
| Check | Result |
|---|---|
| typecheck / lint | exit 0 |
| `npm test` | 57 files, **688 passed** |
| `npm run build` | exit 0 |
| grep `getUserMedia` in `src/**/*.tsx` | no component calls it directly |
| Playwright `@journey\|@entry` (3 projects) | **183 passed**, 0 failed (SC-16 passed) |
| `REPEAT=10 @repeat` | 90 passed |
| Playwright `@visual` | **44 passed, 1 failed**: `S6 baseline › family dashboard…` on d1366 — Asha link not visible after `page.reload()` (IndexedDB). Fails 3/3 re-runs; Family Lens code is untouched by Phase 1 and I did not investigate further. |

`@visual` runs rewrite `testdata/visual-qa/*.png`; I reverted those with `git checkout`.

### Still open
Manual device checklist (all unticked), Kannada native review, live-mode paths (Supabase/Turnstile/extractor) never exercised.

### Known unresolved (outside Phase 1 scope)
`@visual S6 baseline › family dashboard…` (d1366) fails 3/3: the Asha member link is not found after `page.reload()` (Family Lens IndexedDB, `src/family/store.ts`). The Phase 1 diff to `AppState.tsx` only adds `entry: null` to the localStorage store; no Family file changed. Not verified against the pre-Phase-1 build, so it may be pre-existing. Unresolved.
