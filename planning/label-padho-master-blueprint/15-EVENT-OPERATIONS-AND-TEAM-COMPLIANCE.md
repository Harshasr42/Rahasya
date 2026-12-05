# 15 — Event Operations and Team Compliance

> **Owner:** the registered Team Leader. Voice is the announcements monitor and Pipe owns Git and the disclosure sheet.
> **Status:** every item is **Planned** or **Unresolved**. None is organizer-confirmed yet.
> **Use it for:** check-in, IDs, equipment, attendance, Git rules, disclosure, conduct, emergencies.
> **Rule source:** Participant Rule Book pp. 2–5, 10–14. Last updated 2026-12-05.

Status keys: ☐ Planned · ◐ In progress · ☑ Done (only once actually done) · ✔ Organizer-confirmed · ? Unresolved

## 1. Event facts

| Item | Value | Source |
|---|---|---|
| Event | HackBites 4.0: Innovations in Sustainable, Health, Connectivity (I-SHC) | p. 1 |
| Dates / format | 5–6 December 2026, 24 hours, non-stop | pp. 1–2 |
| Venue | Global Academy of Technology, Rajarajeshwari Nagar, Bengaluru | pp. 1–2 |
| Team size | 3–4 members, one Team Leader per team | pp. 2–3 |
| Registration fee | ₹1,000 per team, paid at registration | p. 2 (decoded from the PDF text; visually confirmed by the team) |
| Prize money | ₹50,000 total | pp. 2, 13 (same) |
| Registration opens | 7:45 AM, 5 Dec, at your counter | p. 2 |
| Inauguration | 9:00 AM, GAT Auditorium, 5 Dec | p. 2 |
| T0 / round slots / submission deadline | **Not in the rulebook. Ask organizers.** | ? |
| Coordinators | Listed on p. 14 (phone numbers not copied here; see the PDF) | p. 14 |

## 2. Team register (fill in at check-in; verify against the registration record)

| Technical role | Member name | Registered as Team Leader? | College | Name and USN match the list? |
|---|---|---|---|---|
| Brain | ? | ? | ? | ? |
| Face | ? | ? | ? | ? |
| Pipe | ? | ? | ? | ? |
| Voice | ? | ? | ? | ? |

Rules:
- Exactly 4 members; each student in only one team; no member changes without written organizer approval [p. 3].
- Mixed colleges are allowed [p. 3].
- **The registered Team Leader speaks for the team** [p. 3] and is the primary presenter (doc 14). Any other primary speaker needs organizer permission (C9).

## 3. Check-in checklist [pp. 2, 4]

| # | Item | Who | Status |
|---|---|---|---|
| CI-1 | Arrive before 7:45 AM; find the counter for our team number | All | ☐ |
| CI-2 | Each member shows their college ID; name and USN match the list | All | ☐ |
| CI-3 | If the name, college or USN is wrong, tell the counter volunteers immediately | TL | ☐ |
| CI-4 | Pay the ₹1,000 registration fee | TL | ☐ |
| CI-5 | Collect the kit: HackBites ID card + food coupons | All | ☐ |
| CI-6 | Sign the receipt sheet | All | ☐ |
| CI-7 | **Wear the HackBites ID card at all times on campus** | All | ☐ |
| CI-8 | **Coupons are personal: never share or sell them.** Lost ones may not be replaced. | All | ☐ |
| CI-9 | Attend the inauguration at 9:00 AM, GAT Auditorium | All | ☐ |

## 4. Equipment checklist [p. 5] + team additions

| Item | Rulebook? | Owner | Status |
|---|---|---|---|
| Laptops (≥ 2; ideally 4), with dev setup tested on a throwaway app | p. 5 | All | ☐ |
| Laptop and phone chargers | p. 5 | All | ☐ |
| Extension board | p. 5 | Pipe | ☐ |
| Internet dongle, if available | p. 5 | Pipe | ☐ |
| Project hardware | p. 5: none needed (phones are the hardware) | — | n/a |
| College ID card | p. 5 | All | ☐ |
| 2 mobile hotspots on different networks + power banks | Team | Pipe | ☐ |
| 2 Android + 1 iPhone for camera testing | Team | Face | ☐ |
| Catalogue packs (4–6) + holdout packs (≈10) | Team | Voice | ☐ |
| Kitchen scale (only if the team will measure piece weights; labelled "measured by team") | Team, optional | Voice | ☐ |
| Printed consent script + anonymous participant ID sheet | Team | Voice | ☐ |

## 5. Building-rules compliance [p. 11]

| Rule | What we do | Proof | Owner | Status |
|---|---|---|---|---|
| Build the core during the 24 hours | All application code is written after T0 | First-commit timestamp; full history | Pipe | ☐ |
| Keep code on GitHub and commit regularly | Merge to main at least every 90 min; small commits | Commit log | Pipe | ☐ |
| Solve a real societal problem under I-SHC | Health theme (doc 13 §3) | Round 1 deck | TL | ☐ |
| Planning and research before the event: **allowed** | These planning docs. They hold **no product code**: SQL and TS here are illustrative specs. | Docs dated before T0 | Brain | ☐ |
| Open-source, frameworks, public APIs, templates, free cloud: allowed, **"tell the jury"** | **Disclosure sheet** (§6) in the README and on one slide | README | Pipe | ☐ |
| AI coding assistants allowed if the team can explain every part | Explain sheet + mock Q&A; each owner walks the others through their code at T+12 | Q&A rehearsal log | All | ☐ |
| Not allowed: ready-made code for the project | No pre-written code; no copied project; templates only via official generators (e.g. `create-next-app`), disclosed | Repo history | Pipe | ☐ |
| Not allowed: using data you are not allowed to use | Only our own pack transcriptions, user photos, OFF (ODbL, attributed, P1), USDA FDC (CC0, P1). **No IFCT/DGI reproduction.** | Doc 03 source matrix | Brain | ☐ |
| Not allowed: collecting personal data without consent | Consent script before every interview or test; anonymous IDs; no names, phones or medical data | Consent log (counts only) | Voice | ☐ |
| Organizers may share team name, title and photos | Noted | — | — | ☐ |

**Open question:** may planning docs sit in the repo? Until it is answered (C4), keep `planning/` **outside** the product repo, or add it in a clearly separate commit after T0 labelled "planning docs (pre-event, no code)".

## 6. Disclosure sheet (draft; finalise at T+8)

| Category | Item | Licence / terms | Purpose |
|---|---|---|---|
| Framework | Next.js, React, Tailwind CSS | MIT | Web app |
| Language / tooling | TypeScript, Vitest, fast-check | Apache-2.0 / MIT | Code, tests |
| Libraries | Zod, decimal.js | MIT | Validation, exact arithmetic |
| Backend | Supabase (Postgres, Auth anonymous sign-in) | Supabase terms | Data, RLS |
| Hosting | Vercel | Vercel terms | Deploy |
| Bot protection | Cloudflare Turnstile | Cloudflare terms | Abuse control |
| AI | Anthropic Claude (vision) via API | Anthropic commercial terms | Label text extraction only |
| AI coding assistants | Claude Code (and any others used: list them) | — | Development help |
| Data (P1) | Open Food Facts | ODbL 1.0 / DbCL; images CC BY-SA 3.0 | Barcode lookup |
| Data (P1) | USDA FoodData Central | CC0 / public domain | Ingredient estimates |
| Speech (P1) | Sarvam AI Bulbul | Sarvam terms | Kannada audio |

## 7. Organizer clarifications (ask at check-in)

| ID | Question | Why it matters | Asked | Answer |
|---|---|---|---|---|
| C1 | When is T0, and may coding start before the inauguration? | First-commit compliance | ☐ | |
| C2 | Clock slots for Round 1, Round 2, Stage A and Stage B? | Attendance, sleep plan | ☐ | |
| C3 | Submission deadline, format and contents (repo link, video, deck)? | Final checklist | ☐ | |
| C4 | May pre-event planning docs be in the repo? | Build-rule compliance | ☐ | |
| C5 | Is there a projector or screen, and can a phone be mirrored at judging? | Demo setup | ☐ | |
| C6 | May we invite other attendees for short consented usability tests? | Social-impact evidence | ☐ | |
| C7 | Is Round 1 slides-only, or are mockups allowed too? | Round 1 deck | ☐ | |
| C8 | Confirm the registered Team Leader and the name/USN list | Eligibility | ☐ | |
| C9 | May a member other than the TL present sections, or be the primary speaker? | Pitch roles | ☐ | |
| C10 | Is venue Wi-Fi provided, and is any network restricted? | Demo reliability | ☐ | |

## 8. Attendance [pp. 3, 12]
- **Full team, every round. Missing any round means the team cannot continue.**
- Voice keeps a slot sheet: round, time, location, and "all 4 present" ☐.
- Sleep is never scheduled within 45 min of a slot or a compulsory briefing (doc 08 §7).

## 9. Conduct and disqualification [p. 12]

| Rule | Team practice | ☐ |
|---|---|---|
| Be on time for every round | Slot sheet; alarms 45 min before | ☐ |
| Stay in your area and keep it clean | Bin bag at the desk; clear it every meal | ☐ |
| No harassment, abuse or discrimination | Everyone, including in usability sessions | ☐ |
| No alcohol, smoking or drugs on campus | — | ☐ |
| Don't damage college equipment or networks | No network scanning; respect venue Wi-Fi | ☐ |
| Don't disrupt other teams or event systems | Usability tests only with willing people, briefly, if allowed (C6) | ☐ |
| Follow organisers and volunteers | — | ☐ |
| **DQ:** copied or pre-built work | §5 | ☐ |
| **DQ:** changing members without approval | §2 | ☐ |
| **DQ:** misbehaviour by any member | — | ☐ |
| **DQ:** trying to influence the jury | Usability participants are never judges; no gifts or favours | ☐ |
| **DQ:** missing a round | §8 | ☐ |

"Any rule changes are announced at the venue" [p. 13]. Voice relays each announcement to the team chat within 5 minutes and updates this doc.

## 10. Emergency and demo fallbacks

| Situation | Action | Owner |
|---|---|---|
| Laptop failure | Repo is on GitHub; continue on another laptop | Pipe |
| Power cut | Power banks; the extension board on any working socket | Pipe |
| Network down | Hotspot 1 → hotspot 2 → offline backup video | Pipe |
| Member unwell | Tell organizers immediately (attendance rule); backups take over tasks | TL |
| Live demo fails | Doc 14 §5 | Face |

## 11. Final submission checklist (fill in once C3 is answered)
- ☐ Repo link; first commit after T0; regular commits.
- ☐ README: setup, screenshots, architecture, disclosure sheet, limitations.
- ☐ Backup video.
- ☐ Deck.
- ☐ Submitted before the deadline (time: ?).
