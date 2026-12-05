# 00 — Executive Summary and Index

> **Owner:** the registered Team Leader (TL). Backup: Voice.
> **Status:** Planned. Nothing is implemented or tested yet. T0 is **to be confirmed with organizers**.
> **Use it for:** a one-page view of what Label Padho is, what we build, what is never cut, and where every detail lives.
> **Depends on:** all docs 01–15. The authority order is **Rule Book > venue announcements and written clarifications > approved Label Padho decisions (plan v4) > older docs** (PROJECT.md, playbooks).
> **Last updated:** 2026-12-05.

## 1. Label Padho in one paragraph

Label Padho ("read the label") is a mobile web app for the **Health** theme of HackBites 4.0 [Official p. 6]. A shopper photographs a packaged-food nutrition table. Claude **only copies** the printed values into fixed fields, the user confirms them, and deterministic, tested code turns them into **grams per family member** for portions they are *considering* ("Nothing is recorded as eaten"). Every number can be opened to show where it came from and how it was calculated. The app suggests an **evidence-labelled alternative** from packs the team transcribed twice by hand, showing both its advantage and its trade-offs. If something on a pack looks wrong, **Rahasya Connect** helps the consumer prepare a summary and open FSSAI's official complaint portal. Label Padho never submits complaints and never claims FSSAI verified anything.

## 2. P0 journey: "Check before buying"

1. **Scan & Confirm.** Real label photo → Image Quality Gate (client + LLM) → extraction → Zod and unit/basis validation → extraction-state chips → the user corrects or confirms each field.
2. **Understand Your Family.** Banner: "Compare possible portions for each family member. Nothing is recorded as eaten." → per-person portion (pieces only if the pack declares them, else servings or grams) → absolute grams → optional % of a self-entered target → "How was this calculated?" and "Why should I trust these numbers?".
3. **Choose Better.** The original vs an *Independently double-transcribed from package — not laboratory tested* alternative at a comparable portion → advantage + trade-offs → "Save to shopping list".
4. **Product details.** "Report a concern" → the official FSSAI Food Safety Connect link + disclaimer (P0 minimum). The full Rahasya panel is the first task after G3.

## 3. Never cut (even in the vertical-slice fallback, doc 08 §6)

- the Image Quality Gate;
- the calculation engine's correctness rules and its golden tests;
- null-not-zero; basis and unit normalisation;
- provenance on every displayed value;
- RLS and server-side ownership checks;
- server-side consent enforcement;
- Turnstile verification and quotas;
- Zod validation;
- the honest "Sample — not live" fixture badge;
- the official FSSAI complaint link + disclaimer.

## 4. Doc index

| # | Doc | Owner | What it answers |
|---|---|---|---|
| 00 | Executive Summary and Index (this doc) | TL | What, why, where |
| 01 | Problem, Users and Requirements | Voice / Brain | Who has the problem; FR/NFR IDs |
| 02 | Product and UX Specification | Face | Screens, states, exact wording |
| 03 | Nutrition Data and Trust Engine | Brain | Sources, nutrient record, quality gate, engine, provenance |
| 04 | Evidence-Labelled Smart Alternatives (and Rahasya Connect) | Brain / Face / Voice | Catalogue, eligibility, wording, complaint assistance |
| 05 | Technical Architecture | Pipe / Brain | Stack, DB, contracts, extraction pipeline |
| 06 | Security and Privacy | Pipe | Threats, consent, abuse controls, legal status |
| 07 | Test and Evaluation Plan | Brain / Voice | Every TC ID, golden cases, usability protocol |
| 08 | 24-Hour Hackathon Runbook | TL | Hour-by-hour, gates, cuts, sleep |
| 09 | Research, Competitors and Business | Voice | Evidence sources, competitor check, cost, viability |
| 10 | Judge Q&A Bank | Voice | Answers for every stage |
| 11 | Decision Log, Feedback Log and Judge Simulation | TL / Voice | Why decisions changed; feedback; self-scoring |
| 12 | Implementation Backlog and Traceability Matrix | Brain | Tasks, estimates, requirement → test → rubric |
| 13 | Rulebook Compliance and Scoring Matrix | TL | pp. 1–14 mapped to actions |
| 14 | Round-Specific Pitch and Demo Plan | Voice / TL | Scripts for R1, R2, A, B |
| 15 | Event Operations and Team Compliance | TL / Pipe | Check-in, equipment, Git, disclosure, conduct |

**Reading order on event day:** 00 → 15 → 08 → 14 → 12. For a question about a feature, see 02 → 03/04 → 07.

## 5. Stage facts (summary; full version in doc 14 §0)

| Stage | Time [Official p. 7] | Marks | Weights [Official pp. 8–9] |
|---|---|---|---|
| Round 1: Idea | 3 + 2 min | 50 | 5 × 10 |
| Round 2: Prototype | 5 + 2 min | 50 | 5 × 10 |
| Finals Stage A | 5 + 3 min | 100 | 25 / 20 / 20 / 15 / 10 / 10 |
| Finals Stage B | 7 + 5 min | 50 | 15 / 10 / 10 / 10 / 5 |

Finals restart at zero; winners are decided on A + B out of 150 [Official p. 7]. The tie-breaks are Stage A Social impact → Stage A Working prototype → Stage B total → jury vote [Official p. 13].

## 6. Closing executive decision, per round

| Round | Build | Demonstrate | Measure | Explain | Submit / bring |
|---|---|---|---|---|---|
| **Round 1** | Nothing (no code required [Official p. 7]); deck ready before T0 [Team assumption: R1 is early on Day 1] | 3-screen mockups, 24 h plan | Nothing yet; state the hypothesis and the planned measurement | Problem with 3 cited evidence buckets (doc 09 §1); why it's original; how it can be built | The deck; start the feedback log (doc 11 §2) |
| **Round 2** | P0 to G3 (doc 12 §1) [Team assumption: R2 ≈ T+8–12] | Live P0 journey on a real phone; anything unfinished is shown as Partial/Planned | Golden test pass count; TC-SEC-01 result | R1 feedback → changes; architecture ("Claude extracts, code calculates"); task board | Disclosure sheet (doc 15 §6) visible |
| **Stage A** | Rahasya panel, audit sheet, holdout test, chosen P1 items; freeze at G4 | Full demo incl. "How was this calculated?", the alternative, Rahasya → official portal | Comprehension n / accuracy / median time (doc 07 §6); audit k/k; holdout per-field results | Technical pipeline, evidence ladder, consent model, limits | Backup video ready |
| **Stage B** | Nothing new | 3-screen run (≈1:30) | Same measured results, with limitations | Impact case, viability, ethical monetisation, next steps | Final submission (format and deadline per C3) |

## 7. Open organizer clarifications (doc 15 §7)

| ID | Question | Status |
|---|---|---|
| C1 | T0, and may coding start before the inauguration? | Unresolved |
| C2 | Clock slots for R1, R2, Stage A, Stage B | Unresolved |
| C3 | Submission deadline, format and contents | Unresolved |
| C4 | May planning docs be in the repo? | Unresolved |
| C5 | Projector/screen and phone mirroring at judging | Unresolved |
| C6 | May we invite other attendees for consented usability tests? | Unresolved |
| C7 | Round 1: slides only, or mockups too? | Unresolved |
| C8 | Registered TL and name/USN list | Unresolved |
| C9 | May a non-TL member present sections or be the primary speaker? | Unresolved |
| C10 | Venue Wi-Fi and network restrictions | Unresolved |

Other unresolved items: NIN reference-value licences, provider retention terms (Supabase, Vercel, Cloudflare), FSSAI effective dates (Gazette not yet opened), DPDP Rules commencement.

## 8. Roles at a glance

| Role | Who | Notes |
|---|---|---|
| Registered Team Leader | Whoever is on the registration record (**Unresolved**, doc 15 §2) | Official representative; **primary speaker** [Official p. 3] |
| Brain | ? | Extraction, engine, registries, alternatives, tests. Backup: Pipe |
| Face | ? | UI, camera, Family Lens, Trust, list, i18n, a11y; demo driver; backup speaker. Backup: Brain |
| Pipe | ? | GitHub, deploy, Supabase/RLS/consent, security, seed, disclosure; timekeeper. Backup: Face |
| Voice | ? | Decks, research, packs, transcription #1, usability sessions, feedback log, Q&A lead, announcements monitor. Primary speaker **only** if they are the registered TL or organizers approve (C9) |
