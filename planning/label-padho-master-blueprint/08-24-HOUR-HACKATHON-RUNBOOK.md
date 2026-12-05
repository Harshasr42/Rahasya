# 08 — 24-Hour Hackathon Runbook

> **Owner:** the registered Team Leader runs the clock and makes cut calls with the team. Brain, Face, Pipe and Voice each own their lanes.
> **Status:** Planned. Nothing has been built yet. T0 is **not confirmed**.
> **Use it for:** what each person does each hour, the hard gates, what to cut and when.
> **Depends on:** 12 (task IDs), 14 (pitch times), 15 (operations).
> **Last updated:** 2026-12-05.

## 1. Fixed facts and open facts

| Fact | Status |
|---|---|
| Dec 5–6 2026, GAT Bengaluru, 24 h, team of 3–4 | Official p. 1–2 |
| Registration opens 7:45 AM, Dec 5; inauguration 9:00 AM | Official p. 2 |
| **T0 (official build start)** | **Unresolved.** Confirm with organizers. Do **not** assume it is the inauguration time. |
| Round slots (R1, R2, Stage A, Stage B) and submission deadline | **Unresolved.** Not in the rulebook. |
| Team = 4 members | Confirmed by the team. Names and the registered TL: **Unresolved** (doc 15 §2) |
| First project-code commit after T0; commit regularly | Official p. 11 + team rule |

All times below are **T+h:mm from the confirmed T0**. When organizers announce round slots, re-map the table immediately. Rounds always beat build work.

## 2. Roles (owner / backup)

| Role | Owns | Backup |
|---|---|---|
| **Brain** | Extraction prompt and schema, `/api/extract` LLM gate, calculation engine, reference registry, alternatives engine, unit, golden and property tests, Rahasya summary builder | Pipe |
| **Face** | All 3 screens built against fixtures, camera and **client image-quality checks**, correction UI, Family Lens UI, the "How was this calculated?" and "Why trust" expanders, alternatives and list UI, Rahasya UI, Kannada strings, accessibility | Brain |
| **Pipe** | GitHub, Vercel, Supabase (schema, RLS, anonymous auth, Turnstile, consent tables, rate limits, quotas), upload security, catalogue seed, security tests, disclosure sheet, P1 integrations | Face |
| **Voice** | Round decks and scripts, organizer-announcement monitor, buying packs, transcription #1, holdout photo set, usability sessions (consented), Kannada review contact, feedback log, Q&A lead | Face (presenting), Brain (transcription #2) |
| **Registered TL** (one of the above) | Official representative and primary speaker [Official p. 3] | — |

Transcription #2 (the independent second entry) is split between Brain and Pipe in 20-minute slots (T-41).

## 3. Pre-T0 checklist (no product code)

| # | Item | Owner | Done? |
|---|---|---|---|
| P-1 | Round 1 deck and script (doc 14 §1), 3 timed rehearsals | Voice + TL | ☐ |
| P-2 | Buy **4–6 catalogue packs** (with at least one exact original/alternative pair, e.g. a biscuit and a lower-total-sugar biscuit with its nutrition panel declared) **plus about 10 holdout packs** for the extraction test | Voice | ☐ |
| P-3 | Test API keys with a single curl each (Anthropic, Supabase, Vercel CLI login, Turnstile site key/secret) **from a throwaway folder, not the project repo** | Pipe | ☐ |
| P-4 | Confirm Supabase anonymous sign-in and the CAPTCHA (Turnstile) settings exist on the plan you'll use | Pipe | ☐ |
| P-5 | Ask organizers C1–C9 (doc 15 §7) | Registered TL | ☐ |
| P-6 | Two charged hotspots and power banks | Pipe | ☐ |
| P-7 | Open and cite the evidence sources for Round 1 (doc 03 §1, doc 09 §1) | Voice | ☐ |
| P-8 | Kannada reviewer lined up (a native speaker, reachable by phone) | Voice | ☐ |

## 4. Hour-by-hour (T0 = confirmed start)

| Time | Brain | Face | Pipe | Voice | **Gate** |
|---|---|---|---|---|---|
| 0:00–1:00 | T-02 shared `types.ts`, T-03 API contract, fixtures | T-04 Next.js pages for the 3 screens on fixtures | T-01 repo + **first commit**, Vercel deploy, Supabase project, env vars | Rubric and round-time clarifications; transcription #1 starts | **G0: URL live on a phone; contract frozen** |
| **Round 1 slot** | All four attend | | | TL speaks; Voice logs feedback | Feedback log started |
| 1:00–3:30 | T-10 extraction prompt + schema, T-11 `/api/extract` with the `image_quality` gate, T-12 Zod + unit/basis validation | T-13 camera + resize + EXIF strip, **T-14 client quality checks**, T-15 confirm/edit screen with state chips | T-16 schema + RLS, T-17 anonymous auth + Turnstile (server verify), T-18 upload validation, T-19 consent tables | Transcription #1 of the catalogue; photograph the holdout set; 1–2 consented sessions **only if free** | **G1 (T+3:30): clear photo → validated JSON on a real phone; blurry photo → retake message** |
| 3:30–4:00 | Lunch, staggered so two people are always at the laptops | | | | |
| 4:00–6:30 | T-20 calculation engine (4 bases, decimal, rounding) + T-21 golden tests + T-22 provenance records | T-23 portion steppers, T-24 Family Lens, T-25 "How was this calculated?", T-26 "Why trust" expander; at 6:30, T-27 Kannada strings **only if G2 is green** | T-28 catalogue seed (after reconciling both transcriptions), T-29 list routes, T-30 persistent rate limits + atomic AI quota | Reconcile transcriptions; send the 7 Kannada strings to the reviewer; act on R1 feedback items | **G2 (T+6:30): Family Lens shows per-person grams from a real extraction** |
| 6:30–8:00 | T-31 alternatives eligibility + comparison + tests | T-32 Choose Better screen, T-33 save to list, T-34 Rahasya minimum (official link + disclaimer) | T-35 security smoke tests, integration | Round 2 deck: Done / Partial / Planned + task board | **G3 (T+8): full P0 journey (P0 acceptance, doc 12 §1) on one phone over mobile data** |
| **Round 2 slot** | All four attend | | | TL presents (doc 14 §2) | Feedback logged |
| 8:00–12:00 | T-36 Rahasya summary builder + tests → P1 in order; T-37 freeze model and prompt, run the holdout test | T-38 Rahasya panel → P1 UI in order | T-39 calculation audit sheet (with Voice) → P1 integrations; T-40 disclosure sheet | Audit sheet; 4–6 usability sessions (doc 07 §6) | Rahasya acceptance tests pass |
| 12:00–13:00 | Dinner, staggered | | | | |
| 13:00–17:00 (flexible) | Sleep in 2.5 h shifts, two people at a time (§7). Those awake fix demo-path bugs or run sessions. | | | | — |
| 17:00–19:00 | Demo-path fixes only | Design + accessibility pass | Full security test run (doc 07 §5) | Stage A script; rehearsals 1–2 | **G4 (T+19): feature freeze** |
| 19:00–24:00 | README, architecture, "explain sheet" | Record the 60–90 s **offline backup video** | Backup phone, hotspots, final deploy tag | Stage B script; ≥3 timed rehearsals per stage | Submit early (deadline **to be confirmed**) |

**P1 order** (only after G3 is green): Kannada strings (if not done at 6:30) → Kannada audio → Log what I ate → Share link → catalogue expansion → Quick Add home food → OFF barcode → report incorrect info → freshness flags → manufacturer corroboration.
**P2:** Twilio bot, background jobs, live counter, weekly report. Build these only if everything else is green at T+14, which is unlikely.

## 5. Gates and slip rules
- At each gate, the TL asks: "Does it work on the real phone at the deployed URL?" Yes or no. No partial credit.
- A gate that slips by **more than 45 min** triggers cuts in this order: P2 → P1 from the bottom of the P1 list up → Kannada strings → extra profiles → polish.
- If **G1 or G2** slips by more than 45 min, switch to the **vertical-slice fallback** (§6).
- A bug that loops for **more than 30 min** is escalated at the next standup and cut or simplified.
- **Standups:** every 3 h, 5 min. Each person says done / blocked / cut.
- **Merge to main at least every 90 min.** Main must always be deployable.

## 6. Vertical-slice fallback
One thin path through all three screens:
1. One real photo, through the quality gate, extraction and correction.
2. A **two-profile** Family Lens in grams, with one "How was this calculated?" row.
3. One pre-transcribed alternative pair, then save to the list.
4. The official FSSAI link + disclaimer.

**Never cut, even in the fallback:**
- the image quality gate;
- the engine's correctness rules and golden tests;
- null-not-zero; basis and unit normalisation;
- provenance on every displayed value;
- RLS and ownership checks; server-side consent enforcement; Turnstile verification and quotas;
- Zod validation;
- the honest fixture badge;
- the official complaint link + disclaimer.

## 7. Attendance and sleep
- **All four members attend every round. Missing a round means disqualification** [Official pp. 3, 12].
- When slots are announced, Voice re-plans sleep so **nobody sleeps within 45 min before a slot or a compulsory briefing**.
- The awake member wakes sleepers 45 min before any slot, and each sleeper sets their own phone alarm as a backup.
- One person is always awake to monitor announcements ("Any rule changes are announced at the venue" [Official p. 13]).
- Default shifts, which move if a slot intrudes: Shift A (Brain + Voice) T+13:00–15:30; Shift B (Face + Pipe) T+15:30–18:00. **This overlaps the 17–19 block.** If B can't start until T+15:30, its members join demo fixes at 18:00 and the freeze moves to T+19:30. Record the decision at the standup.

## 8. Fallbacks for external services

| Service | Failure | Fallback |
|---|---|---|
| Claude API | Error, timeout > 15 s, or quota | Retake prompt; if it's down, the **disclosed fixture** with the "Sample — not live" badge. Never presented as live. |
| Supabase | Outage | Read-only fixture mode, disclosed. The demo uses the backup video. |
| Vercel | Deploy fails | Roll back to the previous deployment |
| Sarvam (P1) | Fails | Text, or the browser's Web Speech |
| OFF (P1) | Fails or 429 | Label photo path |
| Venue network | Down | Hotspot 1 → hotspot 2 → backup video |

## 9. Rehearsal log

| # | Stage | Date/time | Duration | Device/network | Stumbles | Fix |
|---|---|---|---|---|---|---|

Target: at least 3 per stage before that stage, including one on the real phone over mobile data and one in front of a stranger.

## 10. End-of-event checklist
- ☐ Deployed URL works on mobile data.
- ☐ Backup video saved offline on 2 devices.
- ☐ Repo pushed; commit history visible; first commit after T0.
- ☐ README with setup, screenshots, the architecture and the **disclosure sheet** (libraries, APIs, AI tools [Official p. 11]).
- ☐ Explain sheet reviewed by all four members.
- ☐ Submission done (format and deadline **to be confirmed**).
