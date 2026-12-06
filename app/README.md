# RAHASYA (ರಹಸ್ಯ)

**Know what's in your food, for the people you shop for.** Indian families buy packaged food every day, but the label
is small, written per 100 g, and says nothing about *your* portion, *your* child or *your* limit. RAHASYA scans the
barcode (or reads the label photo), turns the declared values into your portion — sugar in teaspoons, allergens in
plain words, every additive decoded — shows better-fit alternatives with the reason and the source, tracks each family
member's day against their own limits on the device, and helps a shop hand its customer a bill nutrition summary on
WhatsApp, or a shopper prepare a concern for FSSAI. Every number is traceable to where it came from.

**Problem → solution**
- Labels are per 100 g → RAHASYA calculates your portion with exact decimal arithmetic (never AI arithmetic).
- "Which one is better?" → alternatives in the same category on the same basis, with "Why this?" (source, counts,
  rank reason) and a two-product compare. Never an overall winner.
- Families have different needs → per-person limits (children never get adult values) and a green / amber / red day.
- Shops and concerns → Retail Connect bill summary (consented WhatsApp hand-off) and Rahasya Connect (draft +
  official FSSAI portal; RAHASYA never "submits").

## Run
```bash
cd app
cp .env.example .env.local      # fill in keys (never commit)
npm ci && npx playwright install chromium
npm run dev                     # http://localhost:3000 — More → Samples works with no keys
npm run typecheck && npm test && npm run lint && npm run build
npx playwright test --grep @demo   # the 9-step judges' demo, end to end
```

## Safeguards
- **Privacy:** family members, health notes and the daily log stay on the device (IndexedDB) — never sent to the
  server, AI, logs or the service worker (static tests). A shop customer's phone number lives only in memory and is
  never stored or sent to our server.
- **No invented numbers:** the AI only copies printed values; all maths is deterministic and tested. AI text (bill
  insights, complaint drafts) passes a number guard and fact checks, or a labelled standard text is shown. Missing
  values are "not available", never 0. Prices are entered by the store or "Price unavailable".
- **Provenance:** every value shows its source (your confirmed photo, Open Food Facts community data, the team's
  checked catalogue, or a labelled sample), its date, and inconsistent records are flagged ("Looks inconsistent —
  check the packet"). Status of every feature: `docs/FINAL-REPORT.md` and More → Judges' requirements.

## Disclosure — frameworks, libraries, APIs, AI tools, data (rulebook p. 11)

| Item | Use | Licence / terms |
|---|---|---|
| Next.js, React | App framework | MIT |
| Tailwind CSS | Styling | MIT |
| TypeScript | Language | Apache-2.0 |
| Zod | Input/output validation | MIT |
| decimal.js | Exact decimal arithmetic in the calculation engine | MIT |
| Supabase (Postgres, Auth, supabase-js, @supabase/ssr) | Database, anonymous auth, RLS | Apache-2.0 / MIT; hosted service |
| Google Gemini API (vision, REST `generateContent`) | Label extraction (active provider): copies printed values into structured fields only; no maths | Google Gemini API terms |
| Anthropic API (Claude vision, `@anthropic-ai/sdk`) | Alternative extraction provider, used only if no Gemini key is set | Anthropic API terms |
| Cloudflare Turnstile | Bot protection | Cloudflare terms |
| Vercel | Hosting | Vercel terms |
| Vitest, fast-check | Unit, golden and property tests | MIT |
| Food photographs (Zoshua Colah, Anju Ravindranath, fuseviews, Pratiksha Mohanty via Unsplash) | Decorative photos on Home and section pages | Unsplash License |
| Fraunces, Atkinson Hyperlegible Next (Google Fonts via `next/font`) | Display and body type | SIL Open Font License |
| **Claude Code (Anthropic)** | AI coding assistant used by the team to write code and tests during the event | Anthropic terms |

Data: nutrient values come only from real package photos (user-confirmed) or from the team's two independent
transcriptions of physical packs (status: *Independently double-transcribed from package — not laboratory tested*).
Fixtures are always badged **"Sample — not live"**. No DGI/IFCT reference values are reproduced.
