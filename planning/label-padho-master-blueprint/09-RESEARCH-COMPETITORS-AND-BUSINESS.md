# 09 — Research, Competitors and Business

> **Owner:** Voice. Backup: TL (business), Brain (cost model).
> **Status:** Planned. **No source in §1 has been opened and quoted yet**, and the competitor check (§2) has **not** been done hands-on. Cost figures (§3) are a formula until prices are read from the provider's page.
> **Use it for:** Round 1 evidence slides, the competitor answer, cost per scan, and Stage B viability.
> **Depends on:** 03 §1 (data sources and licences), 14 (where each item is used).
> **Last updated:** 2026-12-05.

## 1. Round 1 evidence sources (three separate buckets)

**Rule:** every statistic on a slide carries its citation, population, setting and year. It goes on a slide **only after Voice has opened the source** and ticked the "Opened" column. A bucket is never used to support a claim it doesn't measure.

| Bucket | Source | Population / setting / year | What we may say | What we may **not** say | Opened? | Exact figures to quote |
|---|---|---|---|---|---|---|
| (a) Burden | ICMR-INDIAB national cross-sectional survey, *Lancet Diabetes & Endocrinology*, 2023 | Adults, urban + rural, states/UTs of India; fieldwork 2008–2020 [to verify] | India has a high burden of diabetes, prediabetes, hypertension and related conditions | Anything about label reading or that our app reduces disease | ☐ | (fill in after opening) |
| (b) Regulation | FSSAI Labelling & Display Regulations, 2020, and amendments (doc 03 §1) | Pre-packaged food sold in India | Most pre-packaged food must carry nutrition information | Exact effective dates of 2026 amendments (Gazette not yet opened; doc 03 §1) | ☐ | (fill in after opening the Gazette) |
| (c) Comprehension | "Food labelling in India: a scoping review of consumer engagement, comprehension, and purchase behaviour", Nov 2025 (Pahlani et al., *Global Health Action*, per doc 14 [to verify]) | 32 India-specific studies, 2014–2024 (as reported) | Its actual findings, quoted verbatim, and its limitations (e.g. most studies cross-sectional, if confirmed) | That an old or single urban supermarket study is a current national figure | ☐ | (fill in after opening) |

Underlying primary studies from the review may be cited directly, with their own population and year.

## 2. Competitor check

**Status: not yet done hands-on.** Each row is filled in only after a team member actually installs or opens the product (date + device). Anything not observed stays "?". **We never describe a competitor's feature from memory on a slide.**

| Product | Type | Checked on (date, device) | Scans labels / barcodes? | Gives a score or rating? | Per-person portion grams? | Shows provenance per value? | Alternative with trade-offs? | Indian languages? | Complaint route? |
|---|---|---|---|---|---|---|---|---|---|
| TruthIn | Indian food scanner app | ☐ | ? | ? | ? | ? | ? | ? | ? |
| Yuka | Food/cosmetics scanner | ☐ | ? | ? | ? | ? | ? | ? | ? |
| Open Food Facts app | Community database app | ☐ | ? | ? | ? | ? | ? | ? | ? |
| Calorie trackers (e.g. HealthifyMe) | Diet tracking | ☐ | ? | ? | ? | ? | ? | ? | ? |

**Our differentiation hypothesis (to confirm against the table):**
1. Planned portions per family member in grams, not a product score.
2. Field-level provenance and an open calculation for every number.
3. Evidence-labelled alternatives with trade-offs, from double-transcribed packs.
4. Refusal to calculate on unreadable or ambiguous data.
5. A route to FSSAI's official complaint portal, without claiming to submit.

If the check shows a competitor already does one of these, the pitch drops that claim.

## 3. Cost per scan

**Formula:** cost per scan = (input tokens × input price + output tokens × output price) / 1,000,000, plus infra (≈ 0 at hackathon scale on free tiers).

| Item | Estimate | Basis |
|---|---|---|
| Image tokens | ≈ 2,460 | Image resized to a long edge of 1568 px (≈ 1568 × 1176); tokens ≈ width × height / 750 (Anthropic vision docs [to verify]) |
| Prompt + schema tokens | ≈ 1,000 | Team estimate |
| Output tokens | ≈ 600 | ~12 fields of structured JSON |
| Input price / output price | **Fill in from https://www.anthropic.com/pricing for the frozen model** | Not looked up yet |
| Retakes | × 1.3 | Team assumption |

**Pitch line (only after the prices are filled in):** "About ₹[x] per scan at [model] list prices, before caching or batching." The real measured average from the event logs (token counts only, no images) replaces this estimate when available.

## 4. Business model and viability (hypotheses, not validated)

| Element | Hypothesis | How we'd test it |
|---|---|---|
| Users | Household shoppers | Comprehension sessions (doc 07 §6), then a Beta |
| Price | Free consumer core | — |
| Possible revenue | Dietitians and clinics (shared lists with consent); community health programmes; grants | 5 interviews per segment (Beta) |
| Adoption path | Households → community groups → dietitians | Referral and retention measured in Beta, **not** claimed now |
| Ethics policy | No selling of family data; sponsored items always labelled and **never** ranked up; alternatives ranked only by the deterministic rules in doc 04 §3 | Public policy page |
| Costs | AI extraction per scan (§3); hosting on free/low tiers; catalogue transcription labour | Measure per 1,000 scans |

## 5. Scalability and sustainability (Stage A, 10 marks)

- **Catalogue growth** through the same double-transcription method, plus manufacturer corroboration for exact variants; freshness flags at 180 days.
- **Licences respected:** OFF (ODbL 1.0; attribution, share-alike for public adapted databases), USDA FDC (CC0, credited), ICMR-NIN DGI/IFCT **only after written permission** (requested; roadmap R-LIC-1).
- **Stack:** serverless + Postgres; no extra infra; the per-household quota caps AI spend.
- **Rules registry:** date-aware FSSAI rules (P1) so the app stays correct as amendments take effect.

## 6. Roadmap

| Phase | Items |
|---|---|
| Beta | Individual adult accounts with recovery; invitations and revocable grants; larger catalogue; native-speaker review of all strings; a proper usability study; NIN permission request |
| Production | Privacy notice, retention schedule, deletion/export, processor agreements, grievance contact, DPDP review once the Rules are verified; incident and breach procedure |
| Later | Kannada/Hindi audio across the app; barcode-first flow with OFF; dietitian sharing; Twilio WhatsApp bot (durable queue) |
