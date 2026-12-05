# 11 — Decision Log, Feedback Log and Judge Simulation

> **Owner:** the registered TL (decisions). Voice (feedback and incident logs, simulation). Backup: Brain.
> **Status:** Planned. The decision log is complete for plan v1 → v4. The feedback and incident logs are **empty** until the event. The judge simulation is a **team self-estimate**, not a prediction.
> **Use it for:** why each decision was made; the master copy of the feedback log (Round 2 criterion "Acting on Round 1 feedback"); incidents (doc 06 §7); where we expect to lose marks.
> **Depends on:** 13 (rulebook), 14 (scripts), 12 (backlog tag `R1-FB`).
> **Last updated:** 2026-12-05.

## 1. Decision-change log (v1 → v4)

| # | Version | Decision | Was | Now | Why | Affects docs |
|---|---|---|---|---|---|---|
| D-01 | v4 | Theme | "Health × Connectivity", WhatsApp as Connectivity | **Health only** | The rulebook defines Connectivity as people ↔ government [Official p. 6] | 01, 13, 14 |
| D-02 | v4 | T0 | Assumed to be the inauguration | **To be confirmed with organizers** (C1) | The rulebook doesn't state it; an early commit risks DQ for pre-built work [pp. 11–12] | 08, 13, 15 |
| D-03 | v4 | Round 1 | Code demo | **No code; deck ready before T0** | No code is required in R1 [p. 7]; planning is allowed [p. 11] | 08, 14 |
| D-04 | v4 | Round 2 needs | Demo only | Demo + **feedback log** + **task board** | Criteria "Acting on R1 feedback" and "Teamwork and plan" [p. 8] | 11, 14 |
| D-05 | v4 | Social-impact evidence | Nice to have | **P0 evidence work**, consented, actual n | Tie-break 1 = Stage A Social impact [p. 13] | 07, 14 |
| D-06 | v4 | Speaker | Voice by default | **Registered TL**; others only with permission (C9) | "One Team Leader speaks for the team" [p. 3] | 14, 15 |
| D-07 | v4 | Attendance and sleep | Fixed sleep blocks | Sleep re-planned around slots; never within 45 min of a slot | Missing a round = DQ [pp. 3, 12] | 08, 15 |
| D-08 | v4 | Disclosure | — | Disclosure sheet of libraries, APIs and AI tools | "Tell the jury" [p. 11] | 15 |
| D-09 | v4 | Consent in research | Informal interviews | Consent script, anonymous IDs, no names/phones/medical data | "Collecting personal data without consent" not allowed [p. 11] | 07, 15 |
| D-10 | v4 patch | Evidence wording | "Package-label checked", "Verified alternative" | Exact evidence statuses; **"Evidence-labelled alternative"**; no generic "Verified" | Two transcriptions don't prove lab accuracy | 02, 03, 04 |
| D-11 | v4 patch | Confidence | Confidence chip / % | **Extraction states** | Self-reported confidence isn't calibrated | 02, 03 |
| D-12 | v4 patch | Provenance metric | "0 unexplained values" | **100% of displayed values traceable; every missing value has a reason** | Measurable and honest | 03, 07 |
| D-13 | v4 patch | Anon-auth security | Client-only CAPTCHA | Server `siteverify`, Postgres rate limits, atomic quota, bypass tests | Serverless instances don't share memory | 05, 06, 07 |
| D-14 | v4 patch | Portions | Pieces by default | Pieces **only** if declared or measured by the team | Piece weight must never be assumed | 02, 03, 14 |
| D-15 | v4 patch | Per-serving maths | Single formula | Dimension-safe: count vs quantity; unit must match | Prevents silent unit errors | 03, 07 |
| D-16 | v4 patch | Rounding | Ad hoc | `formatNutrient()` R1: half-up; 0 vs <0.1 vs null | Consistent and testable | 03, 07 |
| D-17 | v4 patch | Energy | Recompute from macros | **Printed value kept; kcal↔kJ unit conversion only** | Avoid contradicting the label | 03 |
| D-18 | v4 patch | FSSAI wording | Implied verification | "No official FSSAI product-level nutrition verification database"; three things kept apart | Honesty | 03, 10 |
| D-19 | v4 | Image Quality Gate | Not specified | **Mandatory P0**, client + LLM gate, never cut | Unreadable photos produce wrong numbers | 02, 03, 07, 12 |
| D-20 | v4 | Rahasya Connect | — | Complaint **assistance** only; FBO-first caveat; never "submitted" | Real user need without overclaiming | 02, 04, 07 |
| D-21 | v4 | Kannada | P1 | **P0-conditional** (7 strings at T+6:30 if G2 is green) | Access without risking the core | 02, 08, 12 |
| D-22 | v3 | % targets | % of ICMR/FSSAI values | % only against a **user-entered target** | NIN permission; not medical personalisation | 03 |
| D-23 | v3 | Health score / UK FSA thresholds | Considered | **Dropped** | Not Indian, not ours to judge | 01, 03 |
| D-24 | v3 | WhatsApp / Twilio | Core | wa.me share P1; Twilio P2 | Not the core problem | 05, 12 |

**Rule for new decisions:** add a row (D-25…) with the time, who decided, and the docs updated. A decision that conflicts with the rulebook is invalid.

## 2. Feedback log (master copy)

Filled in by Voice within 15 min of each round (doc 14 §1.3). Each accepted item gets a backlog tag `R1-FB-n` in doc 12.

| # | Round | Judge feedback (verbatim) | Importance (H/M/L) | Decision (Act / Defer / Decline + why) | Change made | Evidence (commit, screenshot) | Shown in R2? |
|---|---|---|---|---|---|---|---|
| | | | | | | | |

## 3. Incident log (doc 06 §7)

| Time | What happened | Impact | Action (key rotated, route disabled…) | Participants told? | Owner |
|---|---|---|---|---|---|
| | | | | | |

## 4. Five-judge simulation (team self-estimate)

**Method:** five imagined judge profiles score the **planned** P0 at G3, assuming it works as specified. These are guesses used to find weak spots, not predictions. Re-run after Round 1 with real feedback.

Judges: **J1** technical (AI/ML engineer) · **J2** public-health academic · **J3** startup investor · **J4** UX designer · **J5** government/regulatory officer.

### 4.1 Round 1 (50)
| Criterion (10 each) | J1 | J2 | J3 | J4 | J5 | Avg | Risk |
|---|---|---|---|---|---|---|---|
| Problem fits theme | 8 | 9 | 7 | 8 | 9 | 8.2 | — |
| Understanding the problem | 7 | 7 | 7 | 8 | 8 | 7.4 | Evidence must be cited precisely (doc 09 §1) |
| Original idea | 7 | 7 | 6 | 8 | 7 | 7.0 | "Another scanner": the competitor check must be done |
| Can be built in 24 h | 7 | 7 | 7 | 7 | 7 | 7.0 | Scope looks big; show the gates |
| Social impact | 6 | 7 | 7 | 7 | 8 | 7.0 | Hypothesis only |
| **Total** | | | | | | **36.6** | |

### 4.2 Round 2 (50)
| Criterion | Avg | Risk |
|---|---|---|
| Working progress | 7.0 | G3 slip |
| Technical build | 8.0 | — |
| Design and ease of use | 7.0 | Trust/provenance detail may feel dense |
| Acting on R1 feedback | 7.0 | Needs before/after evidence |
| Teamwork and plan to finish | 8.0 | — |
| **Total** | **37.0** | |

### 4.3 Stage A (100)
| Criterion | Weight | Est. | Risk |
|---|---|---|---|
| Working prototype and demo | 25 | 19 | Live extraction latency or failure on venue network |
| Social impact | 20 | 12 | **Small or missing n**; impact claims limited to comprehension |
| Technical execution | 20 | 16 | — |
| Innovation | 15 | 11 | Differentiation must be visible in the demo, not just stated |
| Scalability and sustainability | 10 | 6 | Catalogue of 4–6 packs looks tiny; cost per scan not filled in |
| Presentation and Q&A | 10 | 7 | Every member must answer |
| **Total** | 100 | **71** | |

### 4.4 Stage B (50)
| Criterion | Weight | Est. | Risk |
|---|---|---|---|
| Strength of impact case | 15 | 9 | Same evidence gap |
| Demo strength | 10 | 7 | — |
| Viability and next steps | 10 | 6 | Revenue is a hypothesis |
| Pitch quality | 10 | 7 | — |
| Q&A handling | 5 | 3.5 | — |
| **Total** | 50 | **32.5** | |

**Estimated A + B: ≈ 103.5 / 150** (self-estimate).

### 4.5 Single highest-leverage improvement

**Run the consented comprehension sessions (doc 07 §6) and get a real n of at least 8.** Stage A Social impact (20) is both the second-largest Stage A criterion **and tie-break 1**, and it also feeds Stage B's impact case (15). It is the lowest-scoring area in the simulation, and it costs no build time if it runs in Voice's slots. Second: make the live demo bullet-proof (hotspot, frozen model, backup video), because Working prototype is 25 marks and tie-break 2.
