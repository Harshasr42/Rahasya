# 04 — Evidence-Labelled Smart Alternatives (and Rahasya Connect)

> **Owner:** Brain (engine), Face (UI), Voice (catalogue transcription). Backup: Pipe.
> **Status:** Planned. Nothing is implemented or tested yet.
> **Naming:** the old working title was "Verified Smart Alternatives". The **user-facing name is "Evidence-labelled alternative"**, and the word "Verified" alone is never shown.
> **Use it for:** the catalogue, alternative eligibility and wording, and Rahasya Connect.
> **Depends on:** 03 (engine, statuses), 07 (TC-ALT, TC-RC), 02 (screens).
> **Last updated:** 2026-12-05.

## 1. What the hackathon catalogue can and cannot prove

| It can show | It cannot show |
|---|---|
| The method works: eligibility checks, comparable-portion comparison and trade-off disclosure on real packs | Market coverage. 4–6 products are a demonstration, not a database. |
| That values were transcribed consistently by two people | That printed values are chemically accurate (no lab testing) |
| That the app refuses to recommend when data is incomplete | That an alternative is healthier for any individual's medical condition |
| Honest provenance and dates | That a product is safe, legal or FSSAI-approved |

## 2. Catalogue

- **P0 size:** 4–6 packs, including **at least one exact original/alternative pair** in one category (e.g. two biscuits with declared per-100 g nutrition).
- **Growth:** toward 12–15 only after G3 (T-53).
- **Collection:** packs are bought before T0, which is research rather than code [Official p. 11].
- **Record fields:**
  - name, brand, exact variant, pack size/net quantity, barcode (if printed), market (India);
  - serving size;
  - every printed nutrient with its basis;
  - ingredients (verbatim), declared allergens (verbatim; "none declared" ≠ "allergen-free");
  - FSSAI licence number (if printed), photos of all panels;
  - transcriber IDs, transcription dates, reconciliation notes;
  - evidence status, `last_verified_at`;
  - recall-search status (always "Not checked by the app" in P0);
  - review status.

**Double transcription (T-41, T-42):**
1. Voice transcribes sheet #1.
2. Brain or Pipe transcribes sheet #2 **without seeing #1**.
3. A diff script lists mismatches. Each one is resolved by re-reading the physical pack, and the resolution is logged.
4. Only then is the record seeded with the status *Independently double-transcribed from package — not laboratory tested*.

## 3. Pipeline (deterministic; the LLM never selects or names products)
1. The original product comes from the confirmed scan, or from the catalogue if it matches.
2. The relevant nutrient comes from the profile's selected goal (e.g. "less total sugars", "less sodium"). With no goal set, the default comparison is total sugars, sodium and saturated fat, all shown neutrally.
3. Search the **same category** in the catalogue.
4. Apply the eligibility checks (§4).
5. Compare at a **comparable portion**: the same mass or volume as the user's selected portion of the original, using each product's own basis (F1 formulas).
6. Compute differences for all comparable nutrients, and flag **trade-offs**: any nutrient that is worse by at least the display precision.
7. Rank eligible candidates by the improvement in the goal nutrient at the comparable portion. Ties are broken by the number of trade-offs (fewer is better), then by data completeness.
8. Explain the result with templates (§6). An LLM may only rephrase a template **in a later phase**. In P0, templates only.

## 4. Eligibility checklist (all must pass)

| # | Check | Fail → |
|---|---|---|
| E1 | Exact product identity (name, brand, variant) recorded | Reject |
| E2 | Variant and pack size recorded | Reject |
| E3 | The goal nutrient is declared on the **same or a convertible basis** for both products | Reject |
| E4 | A comparable portion is computable (no mass↔volume mixing) | Reject |
| E5 | Ingredients transcribed | Reject |
| E6 | Allergen information transcribed. If it is missing or ambiguous, **no allergen suitability claim**. If the profile has a declared allergen restriction, **reject** | Reject or "no allergen claim" |
| E7 | Recall status recorded as an attribute ("Not checked by the app" in P0). Never treated as a safety guarantee | — |
| E8 | Evidence status ≥ *Independently double-transcribed from package* | Reject |
| E9 | `last_verified_at` within the freshness window (P1: 180 days); stale records are shown with their date and never as recently checked | Flag |
| E10 | The goal nutrient improves at the comparable portion | Not a better fit |
| E11 | The candidate is not the same product | Reject |

No eligible candidate gives: **"No verified better-fit alternative is currently available."**

## 5. Whole-food and homemade alternatives
- P0: none, because it needs licensed composition data.
- P1: USDA FDC ingredient-based estimates (CC0), labelled "estimate, not an Indian food-composition measurement".
- Roadmap: IFCT-based estimates after NIN permission.

## 6. Wording rules

| Never | Use instead |
|---|---|
| Safe alternative / diabetic-safe | Better nutritional fit for the selected goal |
| FSSAI-approved alternative | Lower in [nutrient] per comparable serving |
| Guaranteed healthy choice / Verified | Alternative worth considering |
| Bad / forbidden / dangerous / cheat food | Higher in [nutrient] / less suitable for your selected goal |

Card template:
> **[Alternative]** — Lower in total sugars per 30 g (**[x] g vs [y] g**). Trade-off: higher in sodium (**[a] mg vs [b] mg**). Evidence: *Independently double-transcribed from package — not laboratory tested*, checked [date]. Allergens: [as declared / not available].

## 7. Required tests (doc 07 TC-ALT)

| ID | Case | Expected result |
|---|---|---|
| TC-ALT-01 | Seeded values equal both transcriptions | Pass |
| TC-ALT-02 | Two real variants of the same brand with different serving sizes | Comparison at the same grams; correct values |
| TC-ALT-03 | Lower sugar but higher sodium | Recommended **with** a sodium trade-off shown |
| TC-ALT-04 | Candidate missing the goal nutrient | Rejected |
| TC-ALT-05 | Mismatched barcode (barcode on record ≠ scanned barcode) | Identity mismatch; no recommendation |
| TC-ALT-06 | Package vs manufacturer conflict | Package value used; status not upgraded; conflict listed |
| TC-ALT-07 | Missing allergen info with a profile allergen restriction | Rejected; no allergen claim |
| TC-ALT-08 | No eligible alternative | The exact "No verified better-fit…" message |
| TC-ALT-09 | Stale record | Date shown; not described as recent |
| TC-ALT-10 | An LLM-injected product name or value in the extraction text (prompt injection) | Ignored: candidates come only from the catalogue table |

## 8. Rahasya Connect: FSSAI complaint **assistance** (P0 minimum + P0-late panel)

**Purpose:** help a consumer prepare and reach FSSAI's official Food Safety Connect portal when they *suspect* a labelling or safety problem.

**Flow:**
1. From product details, tap **"Report a concern"**.
2. **Preference vs concern gate.** "I just don't want this ingredient or nutrient" goes to the nutrition explanation and alternatives (no complaint). "I suspect something is wrong" continues.
3. **Category.** These are *Label Padho categories; the official form may use different ones*:
   - suspected misleading nutrition or health claim;
   - suspected incorrect or incomplete ingredient declaration;
   - suspected undeclared allergen;
   - suspected adulteration or contamination;
   - expired, spoiled or damaged food;
   - other food-safety or labelling concern.
4. A **neutral explanation**, e.g. "A high sugar level that is correctly declared is not by itself a labelling violation."
5. **Evidence checklist:** photos of the front, nutrition panel and ingredient panel, any claims, the batch/lot and dates, the bill. Tell the user to **attach these directly on the official portal** where applicable.
6. **Summary**, built only from **user-confirmed** fields: product, variant, brand/manufacturer, FSSAI licence no., batch/lot, mfg/expiry, purchase place/date, the user's description. Any missing field shows "not available".
7. **Review**, then **Copy summary**, then **Open official FSSAI Food Safety Connect** (`https://foscos.fssai.gov.in/consumergrievance/Food`). Before opening, explain:
   - this opens the official portal's **landing page**; you log in and follow its complaint steps;
   - FSSAI's system **may forward the complaint to the food business operator first**, with escalation through the relevant authorities (to be verified on the portal FAQ);
   - Label Padho promises no investigation or outcome.
8. Cancel is available at every step.

**Never:**
- declare a product legally unsafe;
- say FSSAI confirmed anything;
- submit on the user's behalf;
- show "submitted" or "resolved" (the strongest state is "portal opened");
- imply an FSSAI API exists;
- include family goals, health data or profile details.

The disclaimer reads: *"Label Padho helps you prepare. You submit on the official portal; FSSAI and the authorities handle the complaint."*

**Data:** the summary is generated client-side and **not stored** server-side.

**Tests TC-RC-01..10 (doc 07):**
- the preference path never reaches complaint preparation;
- a high but declared sugar level shows no violation text;
- the misleading-claim category opens the flow;
- empty fixture fields → "not available", with nothing invented;
- no batch, licence, ingredient or manufacturer is invented;
- the portal-landing, FBO-routing and attach-on-portal text appears before the link;
- the link opens the exact official URL;
- cancel works at every step;
- the data model has no "submitted" state;
- the summary contains no profile or health data.
