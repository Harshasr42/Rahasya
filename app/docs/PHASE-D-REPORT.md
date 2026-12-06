# Phase D report (fast mode) — 2026-12-06

## Done
- Earlier: AI bill insights (validated, template fallback), PNG bill card + share sheet, WhatsApp Kannada voice
  assistant (**fixture-tested, not live**), Kannada switch (**parked**).
- **Retail Connect checklist** (`docs/retail-scope.md`): repeat scan → quantity, check digit, store-internal codes,
  name/price unknown items by hand (labelled), remove + Undo, non-blocking queue, partial total, sugar/sodium source
  breakdown, sanity flag in the summary, consent unticked, number validation + confirmation, message preview, store
  CSV of counts, new bill resets, refresh keeps the bill but never the number.
- **Share links (0004)**: `supabase/migrations/0004_share_links.sql` + rollback; tokens 32 B, only SHA-256 stored,
  ≤ 30-day expiry, revocation, RLS on with no client privileges; routes `POST /api/share`, `GET /api/share/:token`,
  `POST /api/share/revoke`; "Make a private link" after the card, "Turn off" in Saved. **Dry run only — not applied.**
  Until 0004 is applied the button says links aren't switched on yet.
- **Rahasya Connect**: evidence photos (in memory, never uploaded), "Write a draft for me" → `/api/ai/concern-draft`
  (Gemini, guarded: no invented numbers, no submission/verdict wording; else template), editable, copy, official
  portal; never "submitted".
- Bug fixed: bottom nav covered every Sheet's buttons on phones (Sheet now portalled to `<body>`).

## Safeguards
- **S1** phone only in the consent form's memory; cleared on share, cancel, new bill (unmount), pagehide; bill
  serialisation has no customer field; static grep test (retail code never logs or stores/sends the phone; AI and
  card routes have no phone field); E2E RT-07 checks storage before/after and after refresh, and the CSV.
- **S2** bill ID + page-session ID on every queued lookup; answers for another bill/session dropped (unit + RT-06).
- **S3** store-internal 20–29 codes accepted and found in the item master (unit + RT-05).
- **S4** new routes: share create/revoke need the verified bearer JWT + per-user limit, revoke filters on owner,
  Zod `.strict()` bodies, read and concern routes per-IP limited; tests for no/forged token and extra fields.
- **S5** prices only from the item master (labelled simulated), typed by hand (labelled), or "Price unavailable".
- **S6** retail bill, consent and Rahasya Connect screenshots at 360/412/1366, axe 0 serious/critical. **S8** all
  new rows pass.

## Not done / waiting
- Live Gemini calls (bill insights, concern draft): need your OK (cost). Migration 0004 on Supabase: needs approval.
- WhatsApp assistant live test: needs Meta + Sarvam credentials. Kannada: parked.

## Numbers
tsc ✓ · vitest 499 · eslint 0 · build ✓ · secret scan 0 · PGlite 0004 16/16 · Playwright 285/285.
