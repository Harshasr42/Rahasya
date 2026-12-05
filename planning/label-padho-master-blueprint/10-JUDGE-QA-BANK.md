# 10 — Judge Q&A Bank

> **Owner:** Voice (Q&A lead). Answer owners: Brain (AI/engine), Pipe (security/data), Face (UX), TL (anything; hands questions over if organizers allow, C9).
> **Status:** Planned. Answers are drafts; **no mock Q&A has been run yet**. Bracketed values like [n] are filled in only with real results.
> **Use it for:** Q&A in all four stages. Answers are ≤ 20 s. Never claim anything doc 13 lists as Planned or Unresolved as done.
> **Depends on:** 03, 04, 06, 07, 09, 14.
> **Last updated:** 2026-12-05.

**Every member must be able to give the core four** (§E) [Official p. 10: "Every member should be able to answer questions"].

## §A Technical

| Question | Answer | Owner |
|---|---|---|
| AI hallucinates numbers. How do you stop that? | "The AI only copies text into fixed fields; it never calculates. First it reports if the table is readable; if not, we show no numbers and ask for a retake. Unclear fields become 'Not readable', validation flags impossible values, and the user confirms before any maths runs." | Brain |
| How accurate is the extraction? | "We ran an exploratory check on [n] holdout photos: [x]% of fields correct, [h] hallucinated values, with the failures listed. It's a small set, not a validated benchmark." **If not run:** "We haven't run it yet; here's the frozen protocol." | Brain |
| How do you know the maths is right? | "Ordinary code with exact decimal arithmetic, [N] hand-calculated golden tests, property tests, and an audit sheet where two of us hand-calculated every displayed value: [k/k] match." | Brain |
| What if the label is per 100 ml and I enter grams? | "We refuse to calculate and say 'unit mismatch'. We never convert mass to volume without a sourced density." | Brain |
| Why not show a confidence score? | "Model self-confidence isn't calibrated. We show what the user needs to act on: Awaiting confirmation, Needs review, Not readable, Not declared, Corrected by user." | Brain |
| Why Claude, and which model? | "It reads tables in photos well and supports structured output. We froze [model] after comparing on holdout photos." | Brain |
| Where is data stored? Who can see it? | "Supabase Postgres with row-level security per household, plus ownership checks on every server route. Our cross-household test fails closed." | Pipe |
| What stops someone spamming your API? | "Turnstile verified on our server, single-use tokens, persistent rate limits in Postgres, and an atomic daily AI quota per household." | Pipe |
| Prompt injection on a label? | "Label text is treated as data; the output schema is fixed; values are validated and confirmed; alternatives come only from our database, never from the model." | Brain |
| Kcal and kJ? | "We keep what's printed. If only one is printed, we convert with 1 kcal = 4.184 kJ and mark it 'converted'. That's a unit conversion, not recomputing energy from macronutrients." | Brain |
| What did AI coding assistants write? | "They helped; it's on our disclosure sheet. Every part has an owner who can explain it. Ask any of us." | TL |

## §B Impact

| Question | Answer | Owner |
|---|---|---|
| What's the evidence the problem is real? | The three buckets with citations (doc 09 §1). Say what each does **not** show. | Voice |
| Did it help anyone? | "With [n] consenting participants: [x/n] correct without the app, [y/n] with it; median time [t] vs [t'] s. Small convenience sample with learning effects; it's not population evidence." **If n is tiny, say so.** | Voice |
| Who exactly is the user? | "The person buying for a household, often caring for older parents, often more comfortable in Kannada or Hindi." | Voice |
| Is this medical advice? | "No. We show grams for possible portions and optional self-set targets. No diagnosis, no 'safe to eat', no health score." | Voice |
| How is it accessible? | "Browser-only, no install; three screens; a minimal Kannada interface reviewed by a native speaker [if done]." | Face |
| Why would people come back? | "Hypothesis: whenever they're unsure in the shop. We measured comprehension today, not retention; we can't claim retention after 24 hours." | Voice |

## §C Trust and regulatory

| Question | Answer | Owner |
|---|---|---|
| Are your alternatives verified? | "They're independently double-transcribed from the package: two of us typed each pack separately and reconciled the differences. That proves transcription consistency, **not** lab accuracy. We say exactly that on screen." | Voice |
| Does FSSAI verify these values? | "No. As far as we found, there is no public FSSAI product-level nutrition database, and we never claim FSSAI verified anything." | Voice |
| Do you check FSSAI rules? | "Not yet in the app: it says 'Not checked by the app' with official links. A date-aware rules registry is next, and it will only say 'check applicability', never 'non-compliant'." | Brain |
| Does Rahasya file complaints? | "No. It helps you prepare a summary and opens FSSAI's own portal. You log in, attach photos and submit. FSSAI may route it to the company first. We never submit or promise an outcome." | Face |
| Will it flag high-sugar products as violations? | "Never. A correctly declared high value is not a violation; we show the grams and an alternative instead." | Face |
| How do you handle consent in a family? | "Each adult consents for themselves on the device, scoped and revocable, enforced on the server. The owner can't consent for others. It's self-attested in the prototype; real accounts come in Beta." | Pipe |
| Are photos stored? | "Not by us. They're sent to our AI provider, Anthropic, which deletes API inputs within 30 days with some exceptions and doesn't train on them by default. No images or OCR text go in our logs." | Pipe |
| DPDP Act? | "We follow its principles (consent, purpose limitation, minimisation, withdrawal) as good practice. Applicability depends on the Rules' commencement, which we're still verifying." | Pipe |
| Can you use ICMR guidelines? | "Not in the app without NIN's written permission. We link to them and only compute % against targets the user enters." | Brain |

## §D Viability and business

| Question | Answer | Owner |
|---|---|---|
| Who pays? | "Free for families. Hypotheses: dietitians, clinics and community health programmes. Not validated yet." | Voice |
| Cost per scan? | "About ₹[x] at list prices for [model], before caching" (doc 09 §3). If not filled in: "We'll measure it from token counts." | Brain |
| How does the catalogue scale? | "The same double-transcription method, manufacturer corroboration for exact variants, freshness flags; OFF for barcode identity with attribution." | Voice |
| How is this different from TruthIn and others? | "They rate products. We show each person's portion in grams, show where every number came from, refuse to guess, and give alternatives with trade-offs." Only claim differences confirmed in doc 09 §2. | Voice |
| Will you take sponsorship? | "Only clearly labelled, never ranked up, and we never sell family data." | TL |
| What's next? | Doc 09 §6: Beta accounts, catalogue, NIN permission, a usability study. | TL |

## §E The core four (every member, ≤ 20 s each)

1. **Problem:** "Labels are in English, per 100 g, in tiny print. A family shopper can't tell what one packet means for each person."
2. **AI accuracy:** "AI only copies; code calculates. Blurry photos are rejected, unclear fields are marked, and the user confirms before any maths."
3. **Privacy:** "Photos aren't stored by us; data is isolated per household; each adult consents for themselves."
4. **Business:** "Free for families; possible later revenue from dietitians and health programmes, which is a hypothesis."

## §F Questions we don't bluff

If we don't know: "We haven't measured that yet; here's how we would." Never invent a number, a user count or a partnership.
