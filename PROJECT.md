# Label Padho (ಲೇಬಲ್ ಓದು) — HackBites 4.0 project spec

> HackBites 4.0 · GAT Bengaluru · Dec 5–6, 2026 · 24 h · Theme I-SHC (Health × Connectivity)
> Full live playbook: https://claude.ai/artifact/7ZuaxT8sYBQsgBRcnWPmnt
>
> **This folder holds planning docs only. Write NO product code before the event starts (T0).**
> Judges check first-commit dates; code that predates the event can disqualify us. Confirm with coordinators whether this planning file may sit in the repo, or keep it outside the repo.

---

## 1. One line (say it first, word for word)

"Label Padho shows each family member how much of their own daily sugar and salt limit a snack uses, in their own language, and lets a parent share that with the children who worry about them, only if they choose to."

## 2. Problem

- 11.4% of Indian adults have diabetes, 35.5% hypertension (ICMR-INDIAB, Lancet Diabetes & Endocrinology, June 2023).
- Labels are tiny, English, grams per 100 g. Nobody turns them into a decision.
- Apps like TruthIn rate products (1–5) but don't say what one snack means for one person's day.
- Families live apart: a son in Bengaluru can't see how his diabetic father in Mysuru is doing with snacks.

## 3. Persona

Ravi, 29, works in Bengaluru. His father (Appa), 63, has type 2 diabetes, lives in Mysuru, reads Kannada. When Appa is unsure about a snack, he WhatsApps a label photo. Appa chose to share his checks with Ravi.

## 4. The one flow

Label photo → "2 biscuits = all of Appa's added-sugar limit today" → Kannada voice note → shared with Ravi (only if Appa opted in).

## 5. Features

| # | Feature | Tier | Owner | Done by |
|---|---|---|---|---|
| 1 | Family profiles, no login (name, age, diabetic / BP / child / none), stored on device | Core | Builder-2 | T+3 |
| 2 | Food in: barcode scan or label photo (Claude vision). Open Food Facts + local India cache. Source shown per number; label photo wins on disagreement | Core | Builder-1 | T+6 |
| 3 | Share of today's limit per person; servings / ¼ pack when pieces aren't printed; carbs shown for diabetics | Core | Builder-1 | T+8 |
| 4 | Answer in user's language, text + voice (Sarvam: 11 languages incl. Kannada, Hindi, Tamil) | Core | Flex | T+8 |
| 5 | WhatsApp: photo in → voice note out; "retake: move closer, more light" when unreadable | Core | Builder-1 + Flex | T+12 |
| 6 | Opt-in family sharing: "share with Ravi" / "stop"; weekly note to Ravi; "Send now" button for demo | Core | Flex | T+15 |
| 7 | Accuracy test: 30 real packs, Claude vs. hand-typed values, % correct per nutrient, % packs printing pieces | Proof | Flex + Storyteller | T+17 |
| 8 | Healthier swap from same category | Extra | Builder-1 | T+18 |
| 9 | Live scan counter on second screen | Extra | Flex | T+18 |
| – | Online cart screenshot check, missed-call IVR, allergy alerts, FSSAI warning preview | Roadmap | – | – |
| – | Login, chatbot, dark mode, settings, meal plans, generic 1–5 rating | Kill | – | – |

## 6. Scoring rules (`score.ts`, one file a doctor can read)

Traffic-light cut-offs per 100 g of food (UK FSA scheme, until FSSAI publishes Indian thresholds; drinks use lower cut-offs — look up):

| Nutrient | Green | Amber | Red |
|---|---|---|---|
| Sugars | ≤ 5 g | 5–22.5 g | > 22.5 g |
| Fat | ≤ 3 g | 3–17.5 g | > 17.5 g |
| Saturated fat | ≤ 1.5 g | 1.5–5 g | > 5 g |
| Salt | ≤ 0.3 g | 0.3–1.5 g | > 1.5 g |

1. Product colour = worst colour of the four nutrients.
2. Sugar = **added sugar** if the label gives it, else total sugar; screen says which.
3. Salt = sodium × 2.5 when only sodium is given.
4. Daily limits: added sugar 25 g, salt 5 g (ICMR-NIN 2024). Diabetic / BP limits **set by the doctor we consult** (fill in: sugar ___ g, salt ___ g, carbs ___ g), quoted by name.
5. Answer = share of limit one unit uses. Unit = pieces if printed, else one serving, else ¼ pack (net weight is always printed).
6. Always show: "Home food and chai count too."
7. Never "you can eat" / "safe". Only "uses X% of today's limit".
8. Diabetic profile also shows carbohydrates per unit.
9. Show the source of every number (Open Food Facts / label photo). Photo wins on disagreement.
10. Missing value → "not on label", never guess. Child under 2 → "no added sugar" (ICMR).

Write 10 unit tests from real packs.

## 7. Architecture

```
Phone (web app) or WhatsApp
   │ barcode ──► Product lookup: Supabase India cache → Open Food Facts API
   │ miss/photo ─► Claude vision → strict JSON (validated)
   ▼
score.ts rules (ICMR limits, traffic lights, share of limit per person)
   ├─► Verdict screen (% of limit, spoons, carbs for diabetics)
   ├─► Voice: Sarvam TTS (any of 11 languages) → mp3 in Supabase Storage
   └─► Family log (shared only if parent opted in) → weekly note to caregiver
```

**Stack (locked):** Next.js + Tailwind on Vercel (HTTPS needed for camera) · BarcodeDetector API with `@zxing/browser` fallback · Next.js API routes · Claude vision (Anthropic API) · Supabase (Postgres + Storage) · Sarvam AI TTS (browser speech fallback) · Twilio WhatsApp sandbox (Telegram bot fallback) · Open Food Facts.

### API routes (contract to finalise at T+0:30)

| Route | In | Out |
|---|---|---|
| `GET /api/product/:barcode` | barcode | product {name, brand, image, per100g, perServing, servingSize, piecesPerServing?, netWeight, source} or 404 |
| `POST /api/label-photo` | image | same product shape, `source: "label-photo"`, plus `confidence` + validation flags |
| `POST /api/score` | product + profile + todayTotals | colour, shareOfLimit {sugar, salt}, unit, carbs?, messages[] |
| `POST /api/tts` | text, lang | mp3 URL |
| `POST /api/whatsapp` | Twilio webhook (photo, from, body) | 200 immediately; background: photo → score → TTS → Twilio REST reply |
| `POST /api/share` | "share with X" / "stop" commands | sharing state |
| `POST /api/weekly-note` | family id | sends summary to caregiver |

### Claude vision output (strict JSON, validate before scoring)

Fields: per100g {energyKcal, sugarTotal, sugarAdded, fat, satFat, carbs, sodium, salt}, servingSizeG, piecesPerServing, netWeightG, productName, brand.
Validation: sugar ≤ carbs; any per-100 g macro ≤ 100; reject and ask for a retake if fields are missing.

### Data tables (Supabase)

- `products` — India cache from the Open Food Facts export (barcode PK, nutrients, serving, source)
- `scans` — id, family_id, person, product ref, nutrients used, share_of_limit, created_at
- `families` — id, caregiver_phone, parent_phone, sharing_on (bool), lang

### WhatsApp notes

- Twilio times out at ~15 s → return 200 at once, reply via REST API in the background.
- Downloading media needs Twilio auth.
- Free replies only within 24 h of the user's last message; real weekly sends need a Meta-approved template (say so in Q&A).
- Sandbox joins expire after 3 days. Put the join message inside the QR code. Test mp3 delivery tonight.
- Same QR also offers the web app (for judges who won't share their number).

### Env vars (`.env`, never committed)

`ANTHROPIC_API_KEY`, `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `SARVAM_API_KEY`, `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`, `TWILIO_WHATSAPP_FROM`, `TELEGRAM_BOT_TOKEN`

## 8. Safety and consent

- Never "you can eat" / "safe". Always "home food and chai count too".
- Diabetic limits from a real doctor, quoted by name.
- Parent opts in to sharing, "stop" anytime (DPDP Act 2023). Store only snack names, nutrients, dates; never photos of people.
- Not medical advice: "ask your doctor" for diet changes.

## 9. Team roles

- **Builder-1 (backend):** APIs, `score.ts`, WhatsApp pipeline, sharing.
- **Builder-2 (frontend):** screens, camera, language switch, design pass.
- **Storyteller:** stats, slides, demo script, pitch (main speaker unless someone is more confident).
- **Flex:** data cache, TTS, Twilio setup, accuracy test, backup presenter.

Two people run the demo: one talks, one clicks. One Q&A lead.

## 10. 24-hour plan

| Time | Builder-1 | Builder-2 | Storyteller | Flex | Gate |
|---|---|---|---|---|---|
| T0–0:30 | Get rubric | Draw 4 screens: Family · Scan · Share-of-limit · Weekly note | Freeze identity sentence | Wi-Fi + 2 hotspots | Identity frozen |
| 0:30–1:30 | Spec with Claude; API contract; rules | Scaffold Next.js, deploy Vercel | Problem slide | Load India OFF cache | First commit |
| 1:30–4 | product + label-photo routes | Family screen; camera on real phone | Mock Share-of-limit screen | Accuracy sheet (30 packs) | Scan + photo on phone |
| 4–8 | `score.ts` + 10 tests | Share-of-limit screen | Pitch draft; mentor round | Language strings + Sarvam TTS | **Photo → % of limit → voice on live URL** |
| 8–12 | WhatsApp webhook → voice note; retake reply | Language switch; polish | Demo script | Twilio sandbox, QR, test 3 phones | WhatsApp works |
| 12–15 | Share/stop commands; weekly note builder | Weekly note view + Send now | Competitor + business slides | Run accuracy test | Sharing works |
| 15–17 | Sleep A | Polish | Sleep B | Accuracy slide | – |
| 17–19 | Bug-fix demo path | Design pass; extras only if core works | Rehearse ×2 | Full demo ×3 on mobile data | **Feature freeze T+19** |
| 19–20:30 | README + architecture | Record 60–90 s backup video | Final slides + QR | Backup phone as "Appa" | Video saved offline |
| 20:30–23 | Mock Q&A judge | Driver | 3–5 timed rehearsals | Pitch to a stranger | Pitch ≤ 3:00 |
| 23–24 | Submit | App on mobile data | Table setup | Invite passers-by | Submitted |

Build order: web flow first (photo → share of limit → voice on a live URL), then WhatsApp. If Twilio mp3 delivery fails, use Telegram or the web app as the fallback.

Fallback rule: switch the channel, not the idea, if Twilio or Sarvam fails tonight.

Cut order if behind: extras → weekly note in-app instead of WhatsApp. Features 1–5 + accuracy test are never cut. A bug looping 30+ min gets cut. Every teammate must be able to explain each feature's code.

## 11. Demo script (90 s, 4 steps)

1. **0:00** "Appa is diabetic and lives in Mysuru. His grandson left these 'multigrain' biscuits." Appa's phone WhatsApps the label photo. While it processes: "No app to install. Just WhatsApp."
2. **0:25** Kannada voice note plays: "2 biscuits use all of your sugar limit for today. Home food and chai count too." Screen: spoons full, carbs shown.
3. **0:50** Tap Ravi: "2 biscuits = 40% of his limit." Tap Hindi: same answer in Hindi.
4. **1:10** "Appa chose to share with his son." Tap Send now. Ravi's phone buzzes with the weekly note.

After: "Scan this QR — WhatsApp or web — try it with anything in your bag."
No login, no typing, no "let me refresh". Anything hangs 3 s → switch to the backup video.

## 12. Pitch (3:00)

| Segment | Time | Content |
|---|---|---|
| Hook | 0:00–0:15 | "Raise your hand if a parent has diabetes or BP… keep it up if you know what they snacked on this week." |
| Problem | 0:15–0:35 | ICMR-INDIAB stats; ratings don't say what a snack means for one person; families live apart; one parent quote |
| Identity | 0:35–0:45 | One-line sentence |
| Demo | 0:45–2:15 | Section 11 |
| Trust + why us | 2:15–2:35 | Accuracy slide + competitor table |
| Impact + who pays | 2:35–2:50 | "Appa's snacks: unknown → a note every Sunday, with his consent." Buyer: diabetes clinics |
| Close | 2:50–3:00 | Back to Appa and Ravi; identity sentence; "We're open for questions." |

### Competitor table

| Need | TruthIn | Label Padho |
|---|---|---|
| Product health rating | ✓ 1–5 | ✓ red/amber/green |
| ICMR / NIN based | ✓ | ✓ |
| Health profiles | ✓ diabetes, kids, allergies, pregnancy | ✓ diabetes, BP, child |
| Healthier alternatives | ✓ | ✓ |
| Share of daily limit per family member | Not in listing (verify incl. MatchMeter) | ✓ doctor-set limits, carbs |
| Parent shares with child in another city | Not in listing (verify) | ✓ opt-in weekly note |
| Language | English only | 11 Indian languages, spoken |
| No app install | ✗ | ✓ WhatsApp |
| Pack not in database | Upload; team verifies later | ✓ label photo, seconds |

Say about TruthIn, never against it: "TruthIn proved Indians want to understand labels. It tells you if a product is good. Label Padho tells each person what a snack means for their day, and lets parents share it with the children who worry about them."

**Who pays:** free for families; diabetes clinics pay per enrolled patient (doctors can't see snacking between visits). Ask the doctor tonight what they'd pay: ₹___ per patient/month.

## 13. Q&A answers (fill blanks tonight)

| Question | Answer |
|---|---|
| Different from TruthIn? | "TruthIn tells you if a product is good. We tell each family member what share of today's limit a snack uses, in their language, on WhatsApp, and let a parent share that with their children." |
| "2 biscuits" is dangerous for a diabetic | "We never say 'you can eat'. We say it uses all of today's limit; home food counts too. Limits from Dr ___; we show carbs too." |
| You only see snacks | "Yes, the screen says so. We show one snack's share, not a full diet tracker." |
| Will a 63-year-old photograph every snack? | "No need — he checks when unsure. We spoke to N parents; X said they'd use WhatsApp for this." |
| Isn't sharing spying? | "Parent turns it on, types 'stop' to end. Consent under DPDP Act. Snack names and nutrients only." |
| Just Claude + if/else? | "Claude only copies the label into fixed fields. Tested on 30 packs: X% correct. All maths is one rule file a doctor can check." |
| Open Food Facts is crowd-sourced | "Every number shows its source; the label photo wins." |
| How often are pieces printed? | "X of 20 packs. Otherwise a serving or ¼ pack." |
| Who pays? | "Diabetes clinics; Dr ___ said ₹__ per patient/month." |
| What breaks at 1 lakh users? | "OFF rate limits (we cache) and WhatsApp's 24 h rule (Meta-approved template)." |
| Built vs reused? | "Reused: OFF, barcode lib, Claude, Sarvam, Twilio. Built: per-person rules, consent sharing, accuracy test, app." |
| What next? | "Online cart check before paying; missed-call line for feature phones." |

If stuck: "Great question. We haven't solved that yet; our plan is ___." Never bluff, never argue.

## 14. Feasibility and limits

| Feature | Hours | Catch | Fallback |
|---|---|---|---|
| Profiles | 1–2 | – | – |
| Barcode + photo | 4–5 | iPhone needs zxing; glare; partial OFF coverage | Photo; retake prompt |
| Share of limit | 3 | Pieces often not printed; doctor's numbers needed | Serving / ¼ pack |
| Voice | 2 | Sarvam credits limited | Pre-generated audio |
| WhatsApp | 4 | 15 s timeout; mp3 untested; 3-day sandbox | Telegram; web app |
| Sharing + note | 2–3 | Real weekly sends need a template | In-app view |
| Accuracy test | 2 | Needs 30 packs photographed | Fewer packs, say how many |

Limits we can only reduce (say them first): we only see packaged snacks · elders won't check every snack · some labels unreadable · live demo depends on external services.

## 15. Tonight (Dec 4) checklist

- [ ] Interview 3–5 parents aged 55+: would they WhatsApp photos? Share with children? Language? One quote with permission.
- [ ] Survey 10+ younger people (Google Form).
- [ ] Doctor/dietitian: diabetic + BP limits (sugar, carbs, salt); is "X% of limit" safe wording; what a clinic would pay.
- [ ] TruthIn hands-on incl. paid plan trial; fix the competitor table.
- [ ] Check 20 packs: pieces printed? On openfoodfacts.org?
- [ ] Photograph 30 packs for the accuracy test (type true values into a sheet).
- [ ] Buy 5 demo packs: "multigrain" biscuit, "no added sugar" juice, chips, roasted chana/makhana, 1 local brand.
- [ ] Accounts tested (no product code): Anthropic, Supabase, Vercel, Twilio sandbox (send an mp3), Telegram bot, Sarvam (Kannada + Hindi).
- [ ] Download Open Food Facts export, filter to India; confirm datasets are allowed.
- [ ] Deck skeleton, logo, one brand colour (turmeric yellow on near-black). Check "Label Odu" with a Kannada speaker.
- [ ] Everyone can say the identity sentence. Sleep 6+ hours.

## 16. At check-in

- Get the rubric, time limit, judge backgrounds. Technical judges → accuracy test + rule file; business → clinic buyer; social impact → Appa's story.
- Confirm allowed: public datasets, boilerplate, AI tools.

## 17. Sources

- Open Food Facts data/API: https://world.openfoodfacts.org/data
- ICMR-NIN Dietary Guidelines 2024: https://www.nin.res.in/dietaryguidelines/pdfjs/locale/DGI24thJune2024fin.pdf
- ICMR-INDIAB coverage: https://www.downtoearth.org.in/news/health/india-s-diabetes-epidemic-just-got-more-grim-lancet-report-reveals-why-89946
- Misleading labels (ICMR guidelines): https://www.downtoearth.org.in/news/food/food-labels-misleading-india-s-new-dietary-guidelines-warn-96069
- FSSAI labelling FAQ: https://fssai.gov.in/upload/uploadfiles/files/FAQ_Labelling_Display_23_06_2022.pdf
- TruthIn App Store: https://apps.apple.com/us/app/truthin/id6450003063
- TruthIn (Better India): https://thebetterindia.com/372834/truthin-app-healthy-food-choices-scan-barcode-easy-food-labels-foodpharmer
- TruthIn (NITI Aayog): https://frontiertech.niti.gov.in/story/truthin-revolutionizing-food-label-transparency-for-healthier-choices-in-india/
- Twilio WhatsApp Sandbox: https://www.twilio.com/docs/whatsapp/sandbox
- Twilio key concepts (24 h window): https://www.twilio.com/docs/whatsapp/key-concepts
- Sarvam TTS: https://www.sarvam.ai/text-to-speech · Bulbul docs: https://docs.sarvam.ai/api-reference-docs/models/bulbul

Sources came from web search on Dec 4; open each before quoting it on a slide.
