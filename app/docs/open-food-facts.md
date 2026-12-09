# Open Food Facts integration: verified facts

Status: **Phase 1.** The adapter, mapper and lookup are implemented and tested against real staging responses.
No screen calls them yet (that comes in Phase 2).

## Sources read (2026-12-05)
- https://openfoodfacts.github.io/openfoodfacts-server/api/ (intro, versions, rate limits, User-Agent, licence, staging)
- https://openfoodfacts.github.io/openfoodfacts-server/api/ref-cheatsheet/
- https://openfoodfacts.github.io/openfoodfacts-server/api/ref-api-and-product-schema-change-log/
- https://openfoodfacts.github.io/openfoodfacts-server/dev/explain-nutrition-data/
- https://openfoodfacts.github.io/documentation/docs/Product-Opener/v2/search/get-search/

## What the docs say
| Topic | Documented fact | How RAHASYA uses it |
|---|---|---|
| Product read | v3 is current, latest **v3.6**, "recommended for all new integrations". v2 is deprecated. | `GET /api/v3.6/product/{barcode}?fields=…` |
| Search | Structured search is **v2 only** (`/api/v2/search`); v3 search is "not yet implemented". Full-text search isn't offered: `/cgi/search.pl` is legacy and "not recommended", and Search-a-licious is "being built". | No OFF free-text search. Product-name search uses RAHASYA's own catalogue. v2 structured search is used **only** for alternative candidates (Phase 3). |
| Search-as-you-type | "don't use it for a search-as-you-type feature, you would be blocked very quickly" | Never called per keystroke. |
| Rate limits | **15 req/min/IP** for product reads and **10 req/min/IP** for search. HTTP 503 means global overload, "irrespective of the IP address". | App-wide budget of **12** product reads and **8** searches per minute, because all server instances share one egress IP. It's enforced in-process and through the shared `fn_hit_ip` (`off:product`, `off:search`). 429 → `rate_limited`; 503 → `service_unavailable`, with different messages and no retry. |
| User-Agent | `AppName/Version (ContactEmail)` | `RAHASYA/<package version> (${OFF_CONTACT_EMAIL})`. Without a valid address the adapter returns `not_configured` and sends **no** request. |
| Licence | Database ODbL, contents DbCL, images CC BY-SA. "No assurances that the data is accurate." | Attribution line on every OFF view (`lookup.attribution`). No OFF images are used. Values are community data and never "verified". |
| Staging | `https://world.openfoodfacts.net`, basic auth `off:off` (published in the docs) | Default `OFF_BASE_URL`. Basic auth is sent only to the `.net` host. Production must be set explicitly. |

## Observed responses (real staging fixtures in `src/lib/__fixtures__/`)
Captured on 2026-12-05 by `node --env-file=.env.local scripts/off-capture.mjs`. The contact address is redacted in the
files.

- **`off-v3.6-product-found.json`** (Britannia BOURBON, 8901063139374):
  - Envelope: `{code, errors[], product, result{id:"product_found"}, status:"success", warnings[]}`.
  - `product.schema_version` = **1004**. Nutrition is under **`product.nutrition`**:
    - `input_sets[]`, each with `source` ("packaging"), `preparation` ("as_sold"), `per` ("100g"), `per_quantity`
      (100), `per_unit` ("g"), `last_updated_t`, and `nutrients{key:{value, value_string, unit}}`.
    - plus `aggregated_set`.
  - There is **no** flat `nutriments` in v3.6.
  - `serving_size` was `"10"`, with no unit.
- **`off-v3.6-product-not-found.json`**: **HTTP 404**, `{status:"failure", result{id:"product_not_found"}, errors[…]}`.
- **`off-v2-search-biscuits-india.json`**:
  - Query: `categories_tags_en=biscuits&countries_tags_en=india&page_size=10&sort_by=popularity_key&fields=…`.
  - Envelope: `{count:350, page, page_count, page_size, products[], skip}`. Products use the **legacy flat
    `nutriments`** (`<key>_100g`, `<key>_unit`) plus `nutrition_data_per`.
  - 2 of the 10 products have no `product_quantity`.
- **Nutrient filters**: `…-sugars-lt-20-opsyntax.json` (`sugars_100g%3C20`), `…-namesyntax.json` (`sugars_100g_lt_20`)
  and `…-proteins-gt-8-opsyntax.json`.
  - **Both documented syntaxes were ignored by staging.** Each query returned the same `count` (350) and records with
    sugars ≥ 20 g/100 g.
  - Following the approved fallback, Phase 3 **doesn't rely on remote nutrient filtering**. It retrieves by category +
    India country tag and filters and ranks **locally**, with the direction set per goal.
  - The coverage denominator (`totalMatchingRecords`) is therefore the count of records matching the **category and
    country filters only**.
  - Per-100 ml filtering is never attempted remotely.

## Mapping rules (`src/lib/off/mapper.ts`)
- **v3.6:**
  - Only `schema_version` **1004** is accepted. Anything else, or any envelope that differs, → `unrecognised_schema`.
  - Only input sets with `source:"packaging"` and `preparation:"as_sold"` are used.
  - The basis comes from `per` (`100g` / `100ml` / `serving`). For `100g`/`100ml`, `per_quantity` and `per_unit` must
    agree with it. A serving needs an explicit quantity and unit.
  - The value is copied exactly from `value_string`.
  - Units are limited to g/mg/µg for nutrients and kcal/kJ for energy. kJ is used only when kcal is absent.
- **v2 search candidates:**
  - `nutrition_data_per` must be `100g`/`100ml` and agree with `product_quantity_unit`.
  - Name, brand and pack size are required. A record without a pack size is excluded, never given a guessed size.
- **Every record:**
  - Carries `source:"open_food_facts"`, `extractionState:"external_record"`, `evidenceStatus:"external_community"`
    (evidence rank 0), plus the real `retrievedAt`.
  - Missing values → `null` + `not_extracted`, never 0.
  - Sodium and salt are copied separately and never derived from each other.
- **Serving size:** only `"<number> g|ml"` is accepted. `"10"` is ambiguous and becomes `null`.

## Caching
- An in-process LRU sits in front of the `external_product_cache` table (migration 0003; service-role only).
- `ok`/`incomplete` results are kept 60 days (Phase A; was 7) and `not_found` 1 day. Failures are **never** cached.
- After 60 days the record is refreshed. If the refresh fails, the old record is served, labelled with the date it was fetched ("Open Food Facts · fetched {date}").
- Bill-line text searches (Retail, Phase R) are cached under `text:<query>` for 6 hours.
- A cached record keeps its original `retrievedAt`, so it's never shown as freshly checked.
- Until migration 0003 is run, the DB layer is skipped silently and only the memory cache is used.

## Licence (ODbL): how RAHASYA keeps OFF data (Phase A, 2026-12-09)

**What we do**
- OFF records stay in `external_product_cache`, separate and unmodified, with their own provenance: source URL, fetched date and `licence` (`ODbL-1.0`, column added by migration 0007).
- Every OFF view is attributed ("Open Food Facts · fetched {date}", plus the community note on the product screen), and About has an Open Food Facts section with the ODbL mention and a link.
- OFF values are **never** fed into community consensus or into `catalogue_versions`. Community versions are built only from RAHASYA users' own label entries (`contributions`), and the curated catalogue only from the team's double transcription.
- Discovery keeps sources apart: a candidate carries its source (`rahasya_catalogue`, `rahasya_community`, `open_food_facts`, `off_search`), and candidates from different sources are compared, never merged.

**Licensing assumption, for review by a qualified person (not a legal conclusion)**
We assume that keeping OFF records separate, attributed and traceable lets RAHASYA use them alongside its own data without the RAHASYA catalogue becoming a *Derivative Database* that would have to be published under ODbL. This relies on ODbL §4.2–4.6:
- §4.2 Notices: attribution on each view and on About.
- §4.3 Notice for using output (Produced Works).
- §4.4 Share alike: applies to Derivative Databases and to Produced Works built from them.
- §4.5 Limitations of share alike: a Collective Database, where the OFF data is included unchanged alongside independent material, is not a Derivative Database.
- §4.6 Access to the Derivative Database.

Separate tables do **not**, by themselves, guarantee that the result is treated as a collective database.

**Open questions for the reviewer**
1. Is the OFF cache, served next to (but never merged with) curated and community records, a Collective Database under §4.5?
2. Does showing OFF and community values on the same screen (each with its own label) count as a Produced Work under §4.3? If so, is the attribution sufficient?
3. Does the 60-day cache with stale serving need any extra notice?
4. Anything required for the Android app, where the same attribution is shown?

I know of nothing that blocks storing and attributing OFF data. Merging OFF values into community versions would clearly need ODbL publication, and that is not planned.
