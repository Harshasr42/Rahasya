# Rahasya · ರಹಸ್ಯ

A packaged-food label assistant for Indian families and shops. Change the serving size to see the amount for your portion, how it was calculated, and where the original data came from. Missing values stay unknown rather than becoming zero.

**Try the sample first (no API keys or photo needed):** Open the [partly readable label demo](https://rahasya-delta.vercel.app/scan?fixture=partial). Select **Take a photo of the nutrition table** to load the built-in sample, then **Confirm the clear values** → **Continue**. Switch from **1 serving (30 g)** to **Half packet (75 g)** and open the **Total sugars** row to see why it changes from **7.4 g** to **18.4 g**. Protein stays **Not readable**.

**The engineering choice:** AI can help read label text. Regular code does the nutrition arithmetic, and the UI shows where the numbers came from. The [Playwright demo test](app/tests/e2e/demo.spec.ts) includes a sample flow with API requests blocked.

**Project context:** Team Phoenix Bytes submitted Rahasya at HackBites 4.0. The [submission report](app/docs/FINAL-REPORT.md) separates what the team tested live from what was fixture-tested or still needed device testing.

---

## Table of contents

- [Features](#features)
- [Design principles](#design-principles)
- [Tech stack](#tech-stack)
- [Architecture](#architecture)
- [Getting started](#getting-started)
- [Configuration](#configuration)
- [Scripts](#scripts)
- [Testing](#testing)
- [Deployment](#deployment)
- [Security and privacy](#security-and-privacy)
- [Data sources](#data-sources)
- [Known limitations](#known-limitations)
- [Documentation](#documentation)
- [Acknowledgements](#acknowledgements)

## Features

- **Barcode lookup.** Checks the curated RAHASYA catalogue first, then Open Food Facts (India). Validates GS1 check
  digits, accepts alternate GTIN forms and store-internal codes, and offers a photo or manual-entry path when a
  product is not found.
- **Quick View.** Converts per-100 g label values to the user's portion using exact decimal arithmetic. Shows sugar
  in teaspoons, allergen and diet states in four honest categories ("not found" is never presented as "safe"), and
  decodes additives. Every figure links to its formula.
- **Alternatives.** Same-category, same-basis (per 100 g or 100 ml) alternatives ranked by a deterministic engine,
  with a "Why this?" panel listing source, date, and how many records were searched, valid and qualified.
- **Two-product compare.** Side-by-side, one nutrient at a time. Missing values are reported as "cannot compare",
  never as zero, and no overall winner is declared.
- **Family Lens.** Per-person limits (children never receive adult values) and a green / amber / red daily view.
  All family data stays on the device.
- **Saved products.** Full snapshots with source and date that open offline (installable PWA).
- **Retail Connect.** A shop builds a bill and generates a nutrition summary card, shared with the customer through
  WhatsApp with explicit customer consent.
- **Rahasya Connect.** Helps a shopper prepare a concern for FSSAI: an editable draft built from the user's own facts,
  then a link to the official portal. RAHASYA never claims a complaint was submitted.
- **WhatsApp voice assistant.** Webhook with signature verification, rate limiting, and speech-to-text /
  text-to-speech through Sarvam.

## Design principles

1. **No invented numbers.** AI only transcribes printed values from a label photo. All arithmetic is deterministic
   and tested. AI-written text passes schema, fact-id, number-guard and wording checks, or a labelled standard text
   is used instead.
2. **Provenance on every value.** Each figure shows its source (confirmed photo, Open Food Facts, curated catalogue
   or labelled sample) and date. Community data is never presented as verified against the user's packet.
3. **Explicit product identity.** A different flavour, pack size or market is never treated as the same product.
   Identity states are exact, likely, ambiguous, no match, not found. A single resolver
   (`src/lib/productName.ts`) decides every displayed product name.
4. **Inconsistent data is flagged, not ranked.** Records that contradict themselves (for example 0 g sugar with a
   sugar as the first ingredient) are marked and excluded from rankings (`SANITY_V1`).
5. **Typed failure states.** Rate-limited, unavailable, not-found and incomplete are distinct results at every I/O
   boundary. Errors are surfaced, never swallowed.
6. **Validated boundaries.** All external input and third-party responses pass through Zod schemas; unknown
   upstream schemas are rejected.

## Tech stack

| Layer | Technology |
|---|---|
| Framework | Next.js 16 (App Router), React 19, TypeScript |
| Styling | Tailwind CSS |
| Validation | Zod |
| Numerics | decimal.js |
| Database / auth | Supabase (Postgres, anonymous auth, row-level security) |
| AI | Google Gemini (label extraction, checked text); Anthropic Claude as fallback extraction provider |
| Bot protection | Cloudflare Turnstile |
| Messaging / speech | WhatsApp Cloud API, Sarvam |
| Testing | Vitest, fast-check, Playwright, axe-core |
| Hosting | Vercel |

## Architecture

```
app/
├─ src/
│  ├─ nutrition/      Deterministic engines: portion maths, identity, comparability, field validation,
│  │                  multi-nutrient verdicts, SANITY_V1, family limits
│  ├─ lib/off/        Open Food Facts v3.6 client and strict schema mapper
│  ├─ lib/            Product-name resolver, match engine, i18n, extraction, share tokens
│  ├─ app/            Routes and screens; app/api/* are thin handlers over the engines
│  ├─ components/     UI components, including the data-basis panel
│  └─ messages/       UI strings
├─ supabase/          Migrations (0001–0004), checks and rollbacks
├─ tests/e2e/         Playwright suites (360, 412 and 1366 px)
├─ catalogue/         Curated, double-transcribed product records
└─ docs/              Design notes and reports
```

## Getting started

**Prerequisites:** Node.js 20+ and npm. A Supabase project and API keys are needed for live mode; the built-in sample
mode works without them.

```bash
git clone https://github.com/Harshasr42/Rahasya.git
cd Rahasya/app
npm ci
npm run dev                    # http://localhost:3000
```

For sample mode, open `http://localhost:3000/scan?fixture=partial` after starting the app and follow the demo steps above. For live mode, copy `.env.example` to `.env.local`, configure the required services, and apply the SQL files in `app/supabase/migrations/` to your Supabase project in order.

## Configuration

Set in `app/.env.local` (never commit secrets). On Vercel, add the same names as environment variables.

| Variable | Purpose |
|---|---|
| `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Supabase client |
| `SUPABASE_SERVICE_ROLE_KEY` | Server-only privileged access |
| `GEMINI_API_KEY`, `GEMINI_MODEL` | Label extraction and checked text (primary) |
| `ANTHROPIC_API_KEY`, `EXTRACT_MODEL` | Fallback extraction provider |
| `NEXT_PUBLIC_TURNSTILE_SITE_KEY`, `TURNSTILE_SECRET_KEY` | Bot protection |
| `OFF_BASE_URL`, `OFF_CONTACT_EMAIL` | Open Food Facts host and contact (used in the user-agent) |
| `SARVAM_API_KEY` | Speech-to-text and text-to-speech |
| `WHATSAPP_TOKEN`, `WHATSAPP_PHONE_NUMBER_ID`, `WHATSAPP_APP_SECRET`, `WHATSAPP_VERIFY_TOKEN`, `WHATSAPP_GRAPH_VERSION` | WhatsApp Cloud API |

## Scripts

Run from `app/`.

| Command | Description |
|---|---|
| `npm run dev` | Development server |
| `npm run build` / `npm start` | Production build and server |
| `npm run typecheck` | TypeScript check |
| `npm run lint` | ESLint |
| `npm test` | Unit, golden and property tests (Vitest) |
| `npx playwright test` | End-to-end suites (`npx playwright install chromium` first) |

## Testing

- **Unit and property tests** cover the calculation, identity, comparability, validation and verdict engines, the
  Open Food Facts mapper (against captured real responses), and the product-name resolver.
- **End-to-end tests** (Playwright) run user journeys, offline behaviour, A/B compare, retail, family, language,
  PWA and visual checks at three viewport widths, with axe accessibility audits.
- Requirement-to-test mapping is in [`app/TRACEABILITY.md`](app/TRACEABILITY.md).

Recommended pre-release gate: `npm run typecheck && npm run lint && npm test && npm run build`, then
`npx playwright test`.

## Deployment

1. Create a Supabase project and apply the migrations.
2. Import the repository into Vercel with `app/` as the root directory.
3. Add the environment variables above, set `OFF_BASE_URL` to the production Open Food Facts host, and add the
   deployed hostname to the Turnstile widget.
4. Deploy, then register the WhatsApp webhook URL and verify token if the voice assistant is used.

## Security and privacy

- Family profiles, health notes and the daily log are stored in the browser (IndexedDB) and are never sent to the
  server, to AI providers, to logs or to the service worker; static tests enforce this.
- A shop customer's phone number is held in memory only and is never stored or transmitted to RAHASYA servers.
- Secrets are read from environment variables only. Public endpoints are rate limited and protected by Turnstile.
- Supabase tables use row-level security; share links are time-limited and revocable.

## Data sources

Nutrient values come only from user-confirmed package photos, [Open Food Facts](https://world.openfoodfacts.org)
community data (ODbL), or the team's curated catalogue, which is independently double-transcribed from physical
packs and is not laboratory tested. Sample records are always labelled "Sample — not live". No government reference
values are reproduced. Community data is not checked against the user's packet, and the app says so.

## Known limitations

- Open Food Facts has no supported full-text search, so products are matched by barcode or the curated catalogue,
  not by name against Open Food Facts.
- Alternatives reflect Open Food Facts records listed for India and are not market-wide.
- WhatsApp and Sarvam integrations are covered by fixture tests; production credentials are required to run them live.

Details and open items: [`app/ISSUES.md`](app/ISSUES.md) and [`app/docs/FINAL-REPORT.md`](app/docs/FINAL-REPORT.md).

## Documentation

| File | Contents |
|---|---|
| [`app/PRODUCT.md`](app/PRODUCT.md) | Product intent |
| [`app/DESIGN.md`](app/DESIGN.md) | Design system |
| [`app/TRACEABILITY.md`](app/TRACEABILITY.md) | Requirements to tests |
| [`app/docs/open-food-facts.md`](app/docs/open-food-facts.md) | Open Food Facts usage |
| [`app/docs/product-sources.md`](app/docs/product-sources.md) | Data sources and trust levels |
| [`app/docs/family-data.md`](app/docs/family-data.md) | On-device data handling |
| [`app/docs/retail-scope.md`](app/docs/retail-scope.md) | Retail Connect scope and consent |

## Acknowledgements

Open Food Facts contributors; Unsplash photographers (credited in-app); Google Fonts (SIL Open Font License);
Next.js, React, Tailwind CSS, Zod, decimal.js, Supabase, Vitest, fast-check and Playwright.
