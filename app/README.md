# RAHASYA (ರಹಸ್ಯ)

A Kannada-first food-label understanding platform for Indian families.

Photograph a packaged-food nutrition table → the AI (Gemini) **only copies** printed values → you confirm them →
deterministic, tested code shows grams per family member for portions you are *considering*
("Nothing is recorded as eaten"). Every number is traceable. **Rahasya Connect** helps you prepare a
concern and open FSSAI's official portal; RAHASYA never submits complaints and never claims FSSAI verified anything.

Built at HackBites 4.0 (GAT Bengaluru, 5–6 Dec 2026). All project code was written after the official start (T0).

## Run

```bash
cp .env.example .env.local   # fill in keys (never commit)
npm install
npm run dev        # http://localhost:3000  (fixture mode: add ?fixture=clear)
npm run typecheck && npm test && npm run build
```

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
| **Claude Code (Anthropic)** | AI coding assistant used by the team to write code and tests during the event | Anthropic terms |

Data: nutrient values come only from real package photos (user-confirmed) or from the team's two independent
transcriptions of physical packs (status: *Independently double-transcribed from package — not laboratory tested*).
Fixtures are always badged **"Sample — not live"**. No DGI/IFCT reference values are reproduced.
