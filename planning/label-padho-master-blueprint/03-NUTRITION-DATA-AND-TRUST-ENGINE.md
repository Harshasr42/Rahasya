# 03 — Nutrition Data and Trust Engine

> **Owner:** Brain. Backup: Pipe.
> **Status:** Planned. Nothing is implemented or tested yet.
> **Use it for:** source permissions, the nutrient data model, the image-quality gate, extraction, validation, the calculation engine, provenance, and the Trust UI wording.
> **Depends on:** 05 (schema, contracts), 07 (tests).
> **Last updated:** 2026-12-05.

## 1. Source-of-truth matrix

Research was done on **2026-12-05** with automated fetches and web search. "Verified" means the official page was actually opened. Several FSSAI/FoSCoS pages render only with JavaScript and **could not be read**; they are marked as such. **A human must open them in a browser before quoting them.**

| Source | Official URL | Information available | What it can prove | What it cannot prove | API? | Commercial use / permission | Freshness | How we use it | Verification state |
|---|---|---|---|---|---|---|---|---|---|
| **The physical package** | — | Printed nutrition table, ingredients, allergens, FSSAI licence no., batch, dates, claims | What the manufacturer **declared** on this pack | That the declared values are chemically accurate | — | Our own transcription of facts | As printed (pack revision) | Primary data source | n/a |
| **FSSAI Labelling & Display Regulations 2020 + amendments** | https://www.fssai.gov.in/food-law/regulations/amendments/labelling-display (also listed at https://www.fssai.gov.in/cms/amendment-fss-labelling-display.php) | Mandatory label content, nutrition declaration, allergen rules, exemptions, effective dates | What a label **should** contain on a given date | That any product's values are correct | No product API | Government regulation text; we cite and link, and keep our own structured summary | Amended often | Date-aware rules registry (P1, T-59); Round 1 context | **Not read**: the page is JS-rendered. Web search indicates a *L&D First Amendment Regulations, 2026* notified 24 Mar 2026, **in force 1 Jul 2027** (secondary sources; open the Gazette PDF before relying on it). Front-of-pack warning labelling was reported as **proposed**, not in force. "Consolidated Version IX (4 Dec 2026)" and any 1 Jul 2028 provisions are **unverified**. |
| **FoSCoS: FBO licence search** | https://foscos.fssai.gov.in/ | Licence/registration status of a business | That a licence number exists for a business | Anything about product nutrient accuracy | **No documented public API found** | Use via browser only; no scraping; no CAPTCHA bypass | Live | Manual link-out; Trust shows "Not checked by the app" | **Not read** (JS shell) |
| **FoSCoS: Food recall** | https://foscos.fssai.gov.in/food-recall | Recall notices | That a recall was listed | That a product is safe (no record ≠ safe) | **No documented API found** | Browser only | Unknown | Manual link-out; status "Not checked by the app" | **Not read** (JS shell) |
| **FSSAI Food Safety Connect (consumer grievance)** | https://foscos.fssai.gov.in/consumergrievance/Food (general info: …/consumergrievance/general-information; FAQ: …/consumergrievance/faqs) | Consumer complaint filing | That the user can file on the official channel | That a violation occurred | No public API | Link only | — | Rahasya Connect link-out (doc 04 §8) | **Page loads (title "Food Safety Connect") but its content is JS-rendered and was not read.** Secondary sources (incl. a parliamentary reply on eparlib.nic.in and FSSAI's Food Safety Connect pages) say grievances are **forwarded to the concerned FBO and/or State Designated Officer**; a tracking ID is generated; complaints can be re-raised. A human must verify this on the portal and FAQ. |
| **ICMR-NIN Dietary Guidelines for Indians 2024** | https://www.nin.res.in/ (DGI flipbook: …/dietaryguidelines/index.html) | Population dietary guidance (e.g. free/added sugar, salt) | General guidance for populations | Any individual's medical target | No | NIN website footer: *no part may be reproduced… by electronic or mechanical methods without prior written permission*. **Treat DGI content as not reusable in-product without NIN written permission.** | 2024 edition | **External citation and link only.** No numbers are stored or displayed in the app until permission is obtained (roadmap R-LIC-1). | Homepage notice read; **PDF not read** (too large to fetch). Sugar and salt figures **unverified**. |
| **ICMR-NIN Indian Food Composition Tables 2017** | https://www.nin.res.in/ (old PDF link returned 404) | Composition of Indian foods | Reference composition | Packaged product values | No | Requires NIN written permission for electronic reproduction (per the user's brief and the site notice) | 2017 | **Not used.** Request permission (roadmap) | Not read |
| **Open Food Facts** | https://openfoodfacts.github.io/documentation/docs/Product-Opener/api/ ; https://world.openfoodfacts.org/terms-of-use | Community product data | That someone contributed this data | Accuracy (the terms say it is not guaranteed and "must not be used for medical purposes") | **Yes.** v3 is "current, recommended"; latest sub-version **v3.6** (`/api/v3.6/product/{barcode}.json`, per the docs' staging example; confirm against ref-v3); v2 is deprecated and only it has structured search | **ODbL 1.0** (database), **DbCL 1.0** (contents), images **CC BY-SA 3.0**; must attribute with a link; share-alike for public adapted databases; custom User-Agent `AppName/Version (contact)` | Live | P1 barcode lookup only (T-55); "community data" label; the user confirms identity | **Verified.** Rate limits: 15 product reads/min/IP, 10 searches/min/IP |
| **USDA FoodData Central** | https://fdc.nal.usda.gov/ ; https://fdc.nal.usda.gov/api-guide | Generic food and ingredient composition (mostly US) | Reference composition of generic ingredients | Indian cooked recipes; packaged Indian products | Yes (data.gov key) | **Public domain / CC0 1.0**; the source must be credited | Periodic releases | P1 Quick Add recipe estimates, labelled "estimate" | **Verified.** 1,000 req/h/IP; 429 when exceeded |
| **Manufacturer websites** | Per product | Declared nutrition for named variants | What the manufacturer publishes **for that exact variant** | Pack revision match unless the variant, pack size and date align | Rarely | Facts only; cite the URL and access date | Varies | Status "Manufacturer corroborated — exact variant" (P1, T-58) | Per product |
| **Laboratory reports** | — | Measured composition of a sample or batch | That sample's values | Other batches | — | Requires a genuine report | — | **Never awarded in the hackathon** | — |

**There is no public FSSAI product-level nutrition database that verifies nutrient values, as far as this research found.** Label Padho does **not** have one and never claims that FSSAI verified any nutrient.

## 2. Evidence ladder and user-facing statuses

The ladder steps are kept distinct and never merged:

| Step | Meaning | User-facing status (exact wording) |
|---|---|---|
| 1 | AI copied the value from the user's photo | **Extracted from package photo** |
| 2 | The user checked it against the pack | **User-confirmed against package** |
| 3 | Two team members independently transcribed the physical pack and reconciled differences | **Independently double-transcribed from package — not laboratory tested** |
| 4 | Matched an official manufacturer source for the exact variant | **Manufacturer corroborated — exact variant** |
| 5 | A genuine lab report exists for the tested sample or batch | **Independently laboratory-tested** (never used in the hackathon) |
| — | Mixed or limited | **Partially checked** / **Not checked** / **Unavailable** / **Failed** / **Not applicable** |

Two transcriptions establish **transcription consistency only**, not chemical accuracy. "Package-label checked" and any unqualified "Verified" badge are **retired**.

FSSAI-related lines in the Trust panel are kept separate from nutrient evidence:
- "FSSAI labelling-rule checks: **Not checked by the app**" (P0). In P1: "Checked against rules in force on [date] (rule set v…)".
- "FSSAI licence lookup: **Not checked by the app** — check on FoSCoS ↗"
- "Recall search: **Not checked by the app** — search FSSAI recalls ↗. No record does not mean a product is safe."

## 3. Nutrient record (stored per nutrient per product capture)

```ts
type Basis = 'per_100g' | 'per_100ml' | 'per_serving' | 'per_pack';
type ExtractionState = 'awaiting_confirmation' | 'needs_review' | 'corrected_by_user'
                     | 'user_confirmed' | 'not_readable' | 'not_declared';
type UnavailableReason = 'not_declared' | 'not_readable' | 'not_extracted' | 'not_applicable';
type Source = 'package_photo' | 'user_correction' | 'user_entry'
            | 'catalogue_double_transcription' | 'manufacturer';

interface NutrientRecord {
  nutrientId: NutrientId;            // e.g. 'energy','protein','carbohydrate','total_sugars','added_sugars',
                                     // 'total_fat','saturated_fat','trans_fat','sodium','salt','fibre', ...
  printedName: string;               // exactly as printed, e.g. "Total Sugars"
  declaredValue: string | null;      // decimal string as printed; null if unavailable
  declaredUnit: 'g'|'mg'|'mcg'|'kcal'|'kJ' | null;
  basis: Basis | null;
  servingQty: string | null;         // e.g. "30"; only when the basis is per_serving
  servingUnit: 'g'|'ml'| null;
  netQty: string | null; netUnit: 'g'|'ml'| null;   // pack net quantity (for per_pack partials)
  piecesPerServing: string | null;   // only if printed
  pieceWeight: { value: string; unit: 'g'; origin: 'declared'|'measured_by_team' } | null;
  normalised: { value: string; unit: 'g'|'kcal' } | null;   // original kept
  source: Source;
  extractionState: ExtractionState;
  evidenceStatus: EvidenceStatus;    // §2
  unavailableReason: UnavailableReason | null;  // required when declaredValue is null
  productId: string; variantId: string; capturedAt: string;
  modelConfidence?: number;          // internal only, never displayed
}
```

**Never confuse these:** total vs added sugars; sodium vs salt (separate rows; salt is shown only if printed, or if computed **and labelled "calculated from sodium"**, which is a P1 option, off by default); total vs saturated fat; declared vs calculated; package vs estimate.

## 4. Image Quality Gate (mandatory P0)

**Client pre-check (T-14, Face),** run before upload so it costs nothing:

| Check | Method | Fails when (starting values; tuned on holdout photos, versioned `QUALITY_V1`) | Hint shown |
|---|---|---|---|
| Blur | Variance of a 3×3 Laplacian on a 512-px grayscale copy | Variance below threshold | "Hold the packet steady." |
| Dark | Mean luminance | < ~60/255 | "Move to better light." |
| Overexposed/glare | % pixels ≥ 250 | > ~8% | "Tilt the packet to avoid shine." |
| Resolution | Short edge after resize | < ~720 px | "Move closer." |
| Orientation | EXIF orientation applied; camera overlay "keep it straight" | — | — |

**Server LLM gate (T-11, Brain).** The structured output's **first** field is:
```json
{"image_quality": {"nutrition_table_visible": true, "readable": true, "issues": []}}
```
If `readable=false` or `nutrition_table_visible=false`, the route returns `{status:"retake", issues}` and **no nutrient values**.

**Behaviours:**
- **A. Unusable.** Show this exact message: *"The image isn't clear enough to read. Please retake the photo. Keep the packet steady, improve the lighting and make sure the nutrition table is clearly visible."* Add the specific hint and a primary **Retake photo** button.
- **B. Partial.** Keep the legible fields. Mark the others *Not readable*, with "Retake to fill these" or "Enter manually". Never guess.
- **C. Repeated failure.** Offer retake, upload another image, or manual entry (source `user_entry`). Values are never invented.
- **D. Validation still applies** after a passing gate (§6). Uncertain fields become *Needs review*.
- **E. Calculation guard.** The engine only accepts values in `user_confirmed`, `corrected_by_user`, or catalogue double-transcribed states (§5). A failed gate can never produce a complete-looking table.

## 5. Deterministic calculation engine (T-20)

All maths uses `decimal.js`. Intermediates are never rounded, and the unrounded value is stored.

### 5.1 Portion model, dimension-safe
```ts
type Portion =
  | { kind: 'servings'; count: string }                      // e.g. "1.5"
  | { kind: 'quantity'; value: string; unit: 'g' | 'ml' }    // physical amount
  | { kind: 'pieces'; count: string };                       // only if pieceWeight or piecesPerServing is declared or measured
```
Servings count and physical quantity are stored separately and never mixed. Pieces are converted to quantity or servings using **declared** data, or a `measured_by_team` weight (labelled as such). A piece weight is **never assumed**.

### 5.2 Formulas (formulaVersion `F1`)

| Basis | Allowed portion | Formula | Blocked when |
|---|---|---|---|
| `per_serving` | servings | `v × count` | — |
| `per_serving` | quantity | `v × qty / servingQty` | servingQty unknown, **or** qty unit ≠ servingUnit |
| `per_100g` | quantity in **g** | `v × qty_g / 100` | unit is ml ("unit mismatch") |
| `per_100g` | servings | `v × count × servingQty_g / 100` | servingQty unknown or not in g |
| `per_100ml` | quantity in **ml** | `v × qty_ml / 100` | unit is g |
| `per_pack` | fraction of pack, or quantity | `v × qty / netQty` (units must match) | netQty unknown or incompatible → only whole pack (`v × 1`) |

- Mass ↔ volume conversion is **never** done unless a product-specific, sourced density is recorded (none in P0).
- **Worked example:** 12 g total sugars per 30 g serving → a 45 g portion gives 12 × 45 / 30 = **18 g**; 1.5 servings gives 12 × 1.5 = **18 g**.

### 5.3 Energy
- The printed energy value and unit are preserved.
- If only kcal or only kJ is printed, the other is derived with **1 kcal = 4.184 kJ** and tagged "converted".
- This is a **unit conversion only**. It is **not** FSSAI's per-gram macronutrient energy factors. Label Padho never recomputes energy from macros.

### 5.4 Display rounding: `formatNutrient()` (`R1`)
- Rounding mode: ROUND_HALF_UP.
- g: 1 decimal. mg, kcal, kJ: whole numbers. %: whole numbers.
- A true zero displays as "0 g".
- A **positive** value < 0.05 g displays "<0.1 g". Values from 0.05 to 0.099… round to "0.1 g".
- Missing values display the reason ("Not declared" / "Not readable" / …), never 0.

### 5.5 Refusals
The engine returns `{blocked:true, reason}` instead of a number when any of these is true:
- the basis is missing;
- the units are incompatible;
- the value is unconfirmed or unreadable;
- the serving size is unknown for a quantity portion;
- the pack net quantity is unknown for a partial pack.

The UI then shows "Can't calculate: [reason]".

### 5.6 Optional percentage of a target
Shown only when the adult entered a `user_target` with a **unit and time basis** (e.g. "25 g total sugars per day"). It is labelled *"Your own target — not verified by Label Padho"*.

No % is ever shown against:
- FSSAI label reference intakes (label context, average adult);
- ICMR dietary guidance (population guidance; not reusable without permission).

## 6. Validation rules (T-12)
- **Units:** allowed per nutrient. Energy is kcal or kJ; macros are g; sodium is mg or g; anything else → *Needs review*.
- Basis must be one of the four bases; anything else → *Needs review*.
- Negative values → *Needs review*.
- **Sub-components on the same basis** (after unit normalisation): saturated or trans fat > total fat; added sugars > total sugars; total sugars > carbohydrate. Any of these → *Needs review*. They are flags, not auto-corrections, because labels can contain rounding quirks.
- **Totals:** the sum of the macro masses must not exceed the basis mass (per 100 g ≤ 100 g, allowing a rounding tolerance of 2 g). Otherwise → *Needs review*.
- Per-serving and per-100 g columns are both stored if both are printed. If they disagree beyond rounding (computed with servingQty) → *Needs review*, and the user picks the column to use.
- **No arbitrary maximum caps** beyond the physical limits above.

## 7. Provenance completeness metric
**100% of displayed nutritional values have traceable provenance:** source, evidence status, extraction state, product/variant, date and, for derived values, formula ID, version and inputs. Every missing value carries an `unavailableReason`.

## 8. Trust UI ("Why should I trust these numbers?")
The main screen stays simple. The expander lists, per product:
1. Product identity: name, brand, variant, net quantity, and photo date or catalogue date.
2. Nutrient evidence, per row (§2 wording).
3. Calculation: "All calculations use the printed values and formula F1. Tap any row for details."
4. FSSAI regulatory checks, licence lookup and recall search: the §2 FSSAI lines.
5. Unresolved issues: e.g. "Added sugars: Not declared".
6. "Label Padho does not have an official FSSAI product-level nutrition verification database. FSSAI has not verified these values."

## 9. Reference registry (T-44 minimal; T-59 rules registry P1)
```ts
interface ReferenceEntry {
  id: string; type: 'fssai_label_reference_intake' | 'icmr_dietary_guidance' | 'user_target'
                   | 'user_reported_professional_target';
  purpose: string; population: string; basis: string; unit: string; timeBasis: 'per_day' | 'per_serving';
  source: string; version: string; applicableFrom?: string; limitations: string;
  licenceStatus: 'ok' | 'permission_required' | 'unknown'; verificationStatus: 'verified' | 'unverified';
  value?: string;   // ONLY for user targets in P0
}
```
FSSAI rules registry entries carry: rule ID, Gazette reference, `effective_from`, a status as of the evaluation date (`in_force` / `notified_future` / `proposed`), and the evaluation result `check_applicability` (never "non-compliant").

## 10. Accuracy evaluation pipeline
See doc 07 §4. It is exploratory, uses a holdout set separate from the catalogue, and the model, prompt and scoring are frozen before the run.
