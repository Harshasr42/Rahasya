# 01 — Problem, Users and Requirements

> **Owner:** Voice (problem, users, evidence). Brain (requirement IDs). Backup: TL.
> **Status:** Planned. No requirement is implemented or tested. No user research has been run yet; personas are **illustrative**.
> **Use it for:** the problem statement, who we build for, the theme fit, and the FR/NFR IDs used in doc 12's traceability matrix.
> **Depends on:** 09 §1 (evidence sources), 13 §3 (theme fit), 12 §4 (traceability).
> **Last updated:** 2026-12-05.

## 1. Problem statement

Most pre-packaged food in India carries a nutrition table [Official regulation context: FSSAI Labelling & Display Regulations 2020, doc 03 §1]. The table is usually in English, per 100 g and/or per serving, in small print. A household shopper deciding for several people cannot easily answer: **"If Appa eats this much and Ravi eats that much, how much sugar or sodium is that for each of them?"** They also cannot tell how far to trust an app that claims to answer, and they have no simple route to act when a pack looks wrong.

The evidence (doc 09 §1) falls into three separate buckets. They are never mixed on a slide:
- **(a) Burden:** metabolic and NCD burden in India (ICMR-INDIAB, Lancet Diabetes & Endocrinology 2023). This is **context only** and not evidence about labels.
- **(b) Regulation:** labels are required to carry nutrition information (FSSAI L&D Regulations 2020 + amendments).
- **(c) Comprehension:** Indian consumers' engagement with and understanding of labels (Nov 2025 scoping review, reported as covering 32 India-specific studies, 2014–2024). **Findings are quoted only after the paper is opened** (doc 09 §1).

## 2. Target users

| User | Need | What we don't assume |
|---|---|---|
| **Primary: household shopper** (buys for parents, partner, children; often more comfortable in Kannada or Hindi than in label English) | Understand one packet for several people at the moment of buying | That they have a medical condition or a dietitian's target |
| **Secondary: adult family members** | See their own planned portion; set their own target if they want | That the owner may consent for them (they consent themselves) |
| **Tertiary: a consumer who suspects a labelling problem** | Know where to go officially and what to prepare | That a high but correctly declared value is a violation |

**Illustrative persona (named as such in any pitch):** a Bengaluru household with Appa (60s), Amma (50s) and Ravi (teen). The shopper is choosing biscuits. No child profiles are created in the app at any stage until age-specific consent is designed (doc 06 §4); Ravi appears only as an illustrative portion in the pitch.

## 3. Jobs to be done

1. "Tell me exactly what this label says, and let me fix anything you misread."
2. "Show me what the portion each of us is considering means, in grams."
3. "Show me why I should believe these numbers."
4. "If there's a better fit for what we care about, show it honestly, with its downsides."
5. "If something on this pack looks wrong, tell me where to report it officially."

## 4. Theme fit (Health only)

Official theme text [Official p. 6]: *"Build technology-driven solutions that improve overall well-being by enhancing access, affordability, and quality of healthcare and community support services for all."*

- **Access:** printed but hard-to-use information becomes per-person grams, with a minimal Kannada UI (P0-conditional).
- **Affordability:** free core, browser-only, low-cost stack.
- **Quality:** traceable values, no invented numbers, tested maths.

We do **not** claim Connectivity (the rulebook means people ↔ government), Sustainability, disease prevention or clinical outcomes (doc 13 §3).

## 5. Functional requirements

Tier: P0 / P0-cond. / P0-late / P1. Every requirement is **Planned**.

| ID | Requirement | Tier | Detail in |
|---|---|---|---|
| FR-01 | Capture a label photo with a client-side image-quality check (blur, dark, glare, resolution, orientation) | P0 | 03 §4 |
| FR-02 | Extract with Claude via structured output whose first field is `image_quality`; no values if unreadable | P0 | 03 §4, 05 §6 |
| FR-03 | Validate with Zod + unit/basis rules; show extraction states, not confidence | P0 | 03 §6 |
| FR-04 | Correct a field in place, or enter it manually (source `user_entry`) | P0 | 02 §2 |
| FR-05 | Store a nutrient record with provenance for every value | P0 | 03 §3 |
| FR-06 | Calculate with the deterministic engine (4 bases, decimal, F1, R1) and refuse ambiguous input | P0 | 03 §5 |
| FR-07 | "How was this calculated?" on every calculated row | P0 | 02 §3 |
| FR-08 | Profiles with per-adult, self-attested, scoped, revocable consent enforced server-side | P0 | 06 §4 |
| FR-09 | Family Lens: planned portions → absolute grams per person | P0 | 02 §3 |
| FR-10 | Optional % against a user-entered target only ("Your own target — not verified by Label Padho") | P0 | 03 §5.6 |
| FR-11 | "Why should I trust these numbers?" with evidence statuses and FSSAI lines | P0 | 03 §8 |
| FR-12 | Catalogue of 4–6 packs, independently double-transcribed | P0 | 04 §2 |
| FR-13 | Evidence-labelled alternative: eligibility, comparable portion, trade-offs | P0 | 04 §3–4 |
| FR-14 | Save to shopping list | P0 | 02 §4 |
| FR-15 | Rahasya minimum: official FSSAI link + disclaimer | P0 | 04 §8 |
| FR-16 | Rahasya panel: gate, categories, checklist, summary, copy, portal | P0-late | 04 §8 |
| FR-17 | Minimal Kannada UI (7 strings, native-speaker reviewed) | P0-cond. | 02 §6 |
| FR-18 | Disclosed fixture fallback with "Sample — not live" badge | P0 | 02 §7 |
| FR-19 | Log what I ate (explicit confirm, owner only) | P1 | 05 §8 |
| FR-20 | Kannada audio | P1 | 12 T-50 |
| FR-21 | Share link via wa.me (preview, consent, minimum data) | P1 | 06 §4 |
| FR-22 | Quick Add home food (manual or USDA estimate) | P1 | 04 §5 |
| FR-23 | OFF barcode lookup | P1 | 03 §1 |
| FR-24 | Report incorrect info | P1 | 12 T-56 |
| FR-25 | Freshness flags | P1 | 04 §4 E9 |
| FR-26 | Manufacturer corroboration (exact variant) | P1 | 03 §2 |
| FR-27 | Reference registry (P0 minimal) / FSSAI rules registry (P1) | P0 / P1 | 03 §9 |

## 6. Non-functional requirements

| ID | Requirement | Target |
|---|---|---|
| NFR-01 | RLS + server-side ownership on every route | Cross-household access fails closed |
| NFR-02 | Turnstile (server-verified), persistent rate limits, atomic AI quota | Bypass tests return 403 / quota holds |
| NFR-03 | Upload security | Magic bytes, ≤ 5 MB, ≤ 8000 px |
| NFR-04 | Privacy | No photo storage by Label Padho; no image bytes or OCR text in logs |
| NFR-05 | Accessibility | Tap targets ≥ 44 px; contrast AA; screen-reader labels on chips and expanders |
| NFR-06 | Performance | Extraction p90 < 15 s on mobile data [Team target] |
| NFR-07 | Cost control | Per-household daily AI quota |
| NFR-08 | i18n-ready strings | All UI text in `messages/*.json` |
| NFR-09 | Honest wording | No "Verified" badge, no "safe", no "submitted" |
| NFR-10 | Explainability | Every member can explain every part [Official pp. 10–11] |
| EVID-01 | Comprehension evidence | Consented, exploratory, actual n reported (doc 07 §6) |

## 7. Out of scope (hackathon)

Health scores, UK FSA traffic-light thresholds, medical advice, child profiles, laboratory testing, an FSSAI API (none exists that we found), complaint submission or tracking, real accounts (Beta), Twilio bot (P2).
