# 14 — Round-Specific Pitch and Demo Plan

> **Owner:** Voice (scripts, slides, research) · **Speaker:** registered Team Leader (TL) [Official p. 3] · **Backup speaker:** Face
> **Status:** Planned. Nothing in this doc has been rehearsed or tested yet.
> **Use it for:** exact scripts, slide order, timings and Q&A banks for all four judged stages.
> **Depends on:** 13 (scoring matrix), 07 (evidence protocol), 08 (runbook), 10 (full Q&A bank).
> **Rule source:** HackBites 4.0 Participant Rule Book pp. 7–9, 13. Last updated 2026-12-05.

## 0. Stage facts (from the rulebook)

| Stage | Who | Time [Official p. 7] | Marks | Criteria and weights [Official pp. 8–9] |
|---|---|---|---|---|
| Round 1: Idea | All teams | **3 min + 2 min Q&A** | 50 | Problem fits theme 10 · Understanding the problem 10 · Original idea 10 · Can be built in 24 h 10 · Social impact 10 |
| Round 2: Prototype | All teams | **5 min + 2 min Q&A** | 50 | Working progress 10 · Technical build 10 · Design and ease of use 10 · Acting on Round 1 feedback 10 · Teamwork and plan to finish 10 |
| Finals Stage A: Final demo | Top 50 | **5 min + 3 min Q&A** | 100 | Working prototype and demo 25 · Social impact 20 · Technical execution 20 · Innovation 15 · Scalability and sustainability 10 · Presentation and Q&A 10 |
| Finals Stage B: Final pitch | Top 10 | **7 min + 5 min Q&A** | 50 | Strength of impact case 15 · Demo strength 10 · Viability and next steps 10 · Pitch quality 10 · Q&A handling 5 |

Scoring flow:
- Round 1 + Round 2 (out of 100) decide the Top 50.
- **Finals restart at zero.** Stage A picks the Top 10.
- Winners are decided on **Stage A + Stage B, out of 150** [Official p. 7].

Tie-breaks [Official p. 13], in order:
1. Higher Stage A Social impact.
2. Higher Stage A Working prototype.
3. Higher Stage B total.
4. Jury vote.

"Timing is strict. You will be stopped when your time is up" [Official p. 7]. Every script below is written to finish **10–15 s early**.

Clock slots for the rounds are **not stated in the rulebook**. They must be obtained from organizers (doc 15, clarification C2).

### Speaking roles

| Role | Who | Note |
|---|---|---|
| Primary speaker | **Registered Team Leader** | "One Team Leader speaks for the team" [Official p. 3]. Before any other member presents a section, ask organizers (clarification C9). |
| Demo driver | Face (default) | Only touches the phone, which is mirrored to the screen. |
| Q&A lead | Voice | Answers business/research questions. Technical questions go to Brain (engine/AI) or Pipe (security/data). |
| Timekeeper | Pipe | Shows the 1-minute-left card. |

If organizers say only the TL may speak, the TL delivers every script and others answer only when the TL hands over a question, if that is permitted.

---

## 1. Round 1 — Idea (3:00 + 2:00 Q&A, 50 marks)

**Goal:** prove the problem is real, the idea is original and Health-relevant, and the build is credible in 24 h. **No code is required** [Official p. 7]. Whether Round 1 happens before coding starts is **not stated** [Team assumption: it is early on Day 1].

**Ready before T0** (pre-event planning is allowed [Official p. 11]): deck v1, this script, and three timed rehearsals.

### 1.1 Slides and script (target 2:50)

| # | Time | Slide | What the TL says (short form) | Criterion served |
|---|---|---|---|---|
| 1 | 0:00–0:20 | **Hook:** photo of a real biscuit pack's nutrition table | "This table says total sugars per 100 g *and* per serving. If my father eats one serving and my nephew eats two, how much sugar is that for each? Most of us can't answer in 10 seconds, in English or Kannada." | Understanding |
| 2 | 0:20–0:55 | **Problem + evidence (3 boxes, each with citation, population and year)** | (a) *Burden:* ICMR-INDIAB national survey, Lancet Diabetes & Endocrinology 2023, adults: high diabetes and hypertension prevalence (exact figures quoted only after opening the paper). (b) *Labels exist:* FSSAI Labelling & Display Regulations 2020 require nutrition information on most pre-packaged food. (c) *Labels aren't understood:* a Nov 2025 scoping review of **32 India-specific studies (2014–2024)** found persistent gaps between label awareness, comprehension and purchase intention; most studies were cross-sectional (Pahlani et al., *Global Health Action* 2025). | Understanding, Theme |
| 3 | 0:55–1:10 | **Who** | "The person buying for a household: often caring for older parents, often more comfortable in Kannada or Hindi than in label English." | Theme (Health: access to understandable information) |
| 4 | 1:10–1:50 | **Solution: 3 screens (mockups)** | "Scan & Confirm: we read the label, and you check it. Understand Your Family: each person's *possible* portion in grams. Nothing is logged as eaten. Choose Better: an alternative from packs we transcribed twice by hand, with its trade-offs, saved to your list." | Original idea |
| 5 | 1:50–2:10 | **What's different** | "Rating apps judge the product. We show what *one packet* means for *each* family member, show exactly where every number came from, and never invent a value. If something on the pack looks wrong, we help you reach FSSAI's own complaint portal." | Original idea |
| 6 | 2:10–2:30 | **How it works (one diagram)** | "Phone camera → image-quality check → Claude Vision copies the label into fixed fields → our code validates it and does all the maths, with a formula you can open → Supabase with row-level security." | Can be built |
| 7 | 2:30–2:45 | **24-hour plan** | "Four owners. Photo-to-data by hour 3½, Family Lens by 6½, full journey by hour 8. Everything else is optional." | Can be built |
| 8 | 2:45–2:55 | **Impact hypothesis** | "We'll test it today with consenting people: can they answer a label question correctly and faster with Label Padho than without? We'll report the real numbers, however small." | Social impact |

**Never say:** "prevents diabetes", "FSSAI-verified", "safe", "AI-verified", "100% accurate".
**Before slide 2 is final:** every statistic is opened at its source and its citation, population, setting and year go on the slide. ICMR-INDIAB is **burden context only** and is never presented as a label-comprehension study.

### 1.2 Round 1 Q&A bank (2 min; answers ≤ 20 s)

| Likely question | Answer |
|---|---|
| How is this different from TruthIn or other scanners? | "They rate the product. We show each family member's portion in grams, show where every number came from, and offer an alternative with its trade-offs. We'll show you our competitor check." (Hands-on check pending; doc 09.) |
| Can you build this in 24 hours? | "The core is three screens and one calculation module. We have gates at hours 3½, 6½ and 8, plus a thinner fallback slice. Optional features get cut first." |
| AI hallucinates numbers. | "AI only copies text into fixed fields. Blurry photos are rejected, unclear fields are marked 'Not readable', and the user confirms before any maths runs. The maths is ordinary code with tests." |
| Where does nutrition data come from? | "The pack itself, which the user confirms. Our alternatives are packs we transcribed twice by hand. We don't claim lab testing or FSSAI verification." |
| Is this medical advice? | "No. We show grams and optional self-set targets. No diagnosis, no 'safe to eat'." |
| Why will people come back? | "Our hypothesis: whenever they're unsure in the shop. We'll measure comprehension today, not retention. We can't claim retention in 24 hours." |
| Privacy? | "Photos aren't stored by us (they're processed by our AI provider under its terms). Each adult consents for themselves, and the data is isolated per household." |
| Who pays? | "Free for families. Possible later: clinics and dietitians. That's a hypothesis, not validated." |

### 1.3 Post-Round-1 actions (Voice, within 15 min)
Write every judge comment into the **feedback log** (template §2.3). Triage it with the team, then assign changes in the backlog (doc 12, tag `R1-FB`).

---

## 2. Round 2 — Prototype (5:00 + 2:00 Q&A, 50 marks)

**Goal:** show live, honest progress; prove we acted on feedback; show the team and the finish plan.

### 2.1 Script (target 4:45)

| Time | Content | Who | Criterion |
|---|---|---|---|
| 0:00–0:20 | One-line recap + "here's what's live right now" | TL | — |
| 0:20–2:50 | **Live demo on a real phone** (§2.2) | TL narrates, Face drives | Working progress, Design and ease |
| 2:50–3:30 | **Feedback slide:** the 2–3 Round 1 comments we acted on, shown as before/after screenshots or a diff | TL | Acting on R1 feedback |
| 3:30–4:10 | **How it's built:** architecture diagram; "Claude extracts, code calculates"; RLS; tests passing (real count shown) | TL (Brain if permitted) | Technical build |
| 4:10–4:45 | **Team and finish plan:** 4 owners, the task board (Done / Partial / Planned), next gates, risks, backups | TL | Teamwork and plan |

### 2.2 Round 2 demo (only what actually works)
1. Take a photo of a real pack. If it's blurry, the retake message appears; this is shown honestly, not staged.
2. Extracted rows appear with their extraction-state chips. Correct one value.
3. Understand Your Family: set portions for 2–3 consenting or illustrative profiles. Show grams per person and open one "How was this calculated?" row.
4. Choose Better: show the alternative card with its evidence status (*Independently double-transcribed from package — not laboratory tested*), then save it to the list.
5. Anything not working is **listed as Partial or Planned on the task board**, never shown as working.

**If the AI is down:** switch to the disclosed fixture, which visibly shows the badge "Sample — not live", and **say so out loud**.

### 2.3 Feedback log template (doc 11 keeps the master copy)

| # | Judge feedback (verbatim) | Importance (H/M/L) | Decision (Act / Defer / Decline + why) | Change made | Evidence (commit, screenshot) |
|---|---|---|---|---|---|

### 2.4 Round 2 Q&A bank
- "What's real and what's simulated?" → Point to the task board; fixtures carry a visible badge.
- "What did AI write?" → "AI coding assistants helped (disclosed on our sheet). Each owner can explain their code: ask any of us."
- "What's left?" → Read the Planned column and the next gate time.
- "What if the photo is bad?" → Demonstrate the retake path.
- "How do you know the maths is right?" → "Hand-calculated golden tests, plus an audit sheet comparing every displayed value." Give the real pass count.

---

## 3. Finals Stage A — Final demo (5:00 + 3:00 Q&A, 100 marks)

The highest weights are **demo 25**, **impact 20** and **technical 20**. Tie-break 1 is Stage A Social impact, and tie-break 2 is Stage A Working prototype. So the live demo gets the most time, and the impact segment uses **measured, honestly sized** results.

### 3.1 Script (target 4:50)

| Time | Segment | Content | Criterion |
|---|---|---|---|
| 0:00–0:20 | Hook | Hold up the pack. "One packet, three people, three different answers." | Presentation |
| 0:20–2:50 | **Live demo** | §3.2 | Working prototype 25 |
| 2:50–3:40 | **Impact (measured)** | "We tested with **n = [actual]** consenting people, anonymous IDs. Without the app: [x/n] answered a declared-nutrient question correctly, median [t] s. With the app: [y/n], median [t'] s. Small convenience sample, possible learning effects, not population evidence." Then: how Kannada support and the simple 3 screens widen access. | Social impact 20 |
| 3:40–4:15 | **Technical** | Diagram: quality gate → extraction → validation → decimal engine (4 bases) → provenance → RLS and per-adult consent. "[N] golden tests pass; audit sheet: [k/k] displayed values match hand calculation." Exploratory extraction test: report its real size and per-field results. | Technical 20 |
| 4:15–4:35 | **Innovation** | One Scan, Different Portions · field-level provenance · evidence-labelled alternatives · Rahasya Connect. | Innovation 15 |
| 4:35–4:50 | **Scalability and sustainability** | Low-cost stack and cost per scan (doc 09); the catalogue grows through double transcription and manufacturer corroboration; licences are respected (OFF ODbL, USDA CC0, NIN permission sought). | Scalability 10 |

### 3.2 Stage A live demo (≈2:30)
1. **Scan:** a real photo goes through the quality gate and extraction. If the photo is poor, the honest retake appears.
2. **Confirm:** correct one value. The chip changes to *Corrected by user*.
3. **Understand Your Family:** banner "Compare possible portions for each family member. Nothing is recorded as eaten." Portions are set **only in units the pack supports**: pieces only if the pack declares them, otherwise servings or grams. For example, Appa 1 serving, Amma 0.5, Ravi 1.5. The grams differ per person.
4. Open **"How was this calculated?"** on one row: printed value, basis, portion, formula, unrounded and rounded result.
5. Expand **"Why should I trust these numbers?"** to show the evidence statuses.
6. **Choose Better:** the alternative at a comparable portion, with its advantage **and** its trade-off (e.g. lower total sugars but higher sodium, if true). Save it to the list.
7. **Rahasya Connect:** on a pack with a front-of-pack claim, choose "Suspected misleading claim", review the summary (missing fields show "not available"), copy it, then open the official portal's landing page. Say: "This opens FSSAI's own portal. The consumer logs in, attaches the photos and submits. We never submit or resolve complaints. FSSAI may route it to the company first."

### 3.3 Stage A Q&A (3 min)
Use doc 10 §A (technical), §B (impact), §C (trust/regulatory). Prioritise: hallucination, the double-transcription meaning, consent model, sample size, cost per scan.

---

## 4. Finals Stage B — Final pitch (7:00 + 5:00 Q&A, 50 marks)

Stage B is scored independently of Stage A, but **winners are decided on A + B** [Official p. 7]. Weights: impact case 15, demo 10, viability 10, pitch 10, Q&A 5.

### 4.1 Script (target 6:45)

| Time | Segment | Content | Criterion |
|---|---|---|---|
| 0:00–0:30 | Hook | A real household moment (from a consented interview if we have one; otherwise an **illustrative** persona, named as such) | Pitch quality |
| 0:30–1:30 | Problem scale | The three evidence buckets with full citations (§1.1 slide 2). Say what the evidence does *not* show (most studies are cross-sectional). | Impact case 15 |
| 1:30–3:00 | Demo | Live 3-screen run (≈1:30). If the network is bad, play the 60–90 s backup video, **stated as recorded**. | Demo 10 |
| 3:00–4:00 | Measured impact | Comprehension results with n and limitations; feedback we acted on; what users found confusing and what we changed | Impact case 15 |
| 4:00–5:15 | Viability | Free consumer core; cost per scan with assumptions; adoption path (households → community groups → dietitians, hypothesis); an ethical monetisation policy (no selling family data; sponsored items clearly labelled and never ranked up) | Viability 10 |
| 5:15–6:15 | Next steps + trust | Beta: individual accounts, larger catalogue with manufacturer corroboration, NIN permission request, native-speaker review, usability study. Production: legal and privacy review, DPDP compliance work. | Viability 10 |
| 6:15–6:45 | Close | Back to the household moment. "Know what's inside. Choose what's better." | Pitch quality |

### 4.2 Stage B Q&A (5 min)
Use doc 10 in full. Five minutes means roughly 8–10 questions, so every member must be able to answer the core four (problem, AI accuracy, privacy, business) [Official p. 10: "Every member should be able to answer questions"].

---

## 5. Backup plan (all stages)

| Failure | Response | Owner |
|---|---|---|
| Venue Wi-Fi down | Mobile hotspot 1, then hotspot 2 | Pipe |
| Claude API down or slow (> 15 s) | Disclosed fixture with the "Sample — not live" badge, said aloud | Face |
| Phone mirroring fails | Laptop browser at mobile width | Face |
| Everything fails | 60–90 s offline backup video, **stated as recorded** | TL |
| Time running out | Skip the Rahasya step (Stage A) or the next-steps detail (Stage B); never skip the core demo | Pipe shows a card |

## 6. Rehearsal plan
- At least **3 full timed rehearsals per stage** with a stopwatch, the last one on the real phone over mobile data.
- **One rehearsal in front of a stranger.** Fix whatever confused them.
- Log each rehearsal's time and any stumble in doc 08 §9.
