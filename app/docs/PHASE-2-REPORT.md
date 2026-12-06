# Phase 2 Report: Product discovery and exact identification

Branch `final-build`, base `ef84864`. Nothing committed, pushed, migrated or deployed.

## What changed (by task)
- **T0** Real probes (4 OFF product reads, 4 Search-a-licious queries). Fixtures recorded: `off-v3.6-product-lays`, `off-v3.6-product-maggi-qty-no-unit`, `sal-search-parle-g`, `sal-search-bad-filter-400` (contact address redacted; checked).
- **T1** `contracts/candidate.ts` (ProductCandidate, verdicts, provider statuses, IdentityHandoff, ManualIdentity), `products/normalise.ts` (Kannada-safe text, canonical GTIN, decimal pack parsing).
- **T2** `products/classify.ts`: eight verdicts with recorded reasons, built on `resolveIdentity` (now Kannada-safe).
- **T3** `products/sources/{catalogue,off}.ts`, `lib/off/identity.ts`: returned-code check, pack kept apart from variant, identity kept when nutrition is unreadable.
- **T4** `products/productDiscovery.ts` (candidates, verdict, provider outcomes, cancellation), `products/breaker.ts`, `products/discover.server.ts` (one pipeline), `products/response.ts`; WhatsApp now uses it (`whatsapp/lookup.ts`, new "unsure" reply).
- **T5** `IdentityCandidates.tsx`, BarcodeScreen confirm / identified-without-nutrition states, "This isn't my product", `AppData.identity`, `products/handoff.ts`.
- **T6** `products/search.ts` (query parser, deterministic ranking), catalogue route rewrite, `lib/off/textSearch.ts` + `/api/products/search/external` (explicit "Search more sources"), SearchScreen.
- **T7** `products/recovery.ts` + `AppData.recovery`, `ManualIdentityForm.tsx`, recovery options on barcode and search screens.
- **T8** Kannada keys (identity, manualId, recovery, search additions) with the parity test extended to those namespaces.

## Gate (actual results)
| Check | Result |
|---|---|
| `npx tsc --noEmit` | exit 0 |
| `npx eslint` | exit 0, no warnings |
| `npx vitest run` | 65 files, **845 passed** |
| `npm run build` | exit 0 |
| `npx playwright test --grep "@journey\|@entry"` (m360, m412, d1366) | **222 passed** (183 Phase 1 + 39 new DS-01…DS-13) |
| `npx playwright test --grep @visual` | 44 passed, **1 failed**: S6 Family Lens on d1366 (same failure as Phase 1, untouched by Phase 2) |
| `getUserMedia` in `src/**/*.tsx` | none |

`@visual` rewrote 39 PNGs in `testdata/visual-qa`. Reverting them with `git checkout` was blocked by the permission classifier; they are left modified for the owner to revert or review.

## Known, not done
- Manual device checklist and live-mode paths (real Supabase, Turnstile, extractor) still not exercised.
- Production OFF base URL not set (`OFF_BASE_URL` unset → staging with documented auth); product reads against staging data only.
- Search-a-licious: production rate limit undocumented (shares the 8/min OFF search budget); returns no country, so its candidates have market UNKNOWN; a Kannada query matched nothing.
- No barcode index / `pg_trgm` (not approved): catalogue barcode lookup is unindexed; search narrows by a 3-character prefix per word then ranks locally. Accent-insensitive search relies on the database's ILIKE for the first step.
- Kannada strings are machine-drafted: native-speaker review required.
