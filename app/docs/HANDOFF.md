# RAHASYA — handoff to another laptop / a new chat (2026-12-06)

Everything is committed on branch **`final-build`**. Nothing was deployed, merged or migrated.

## 1. On THIS laptop (once)
1. Push the branch to GitHub. Claude doesn't push without your OK, so run it yourself:
   ```
   git push -u origin final-build
   ```
2. Copy **`app/.env.local`** to the other laptop **privately** (USB, password manager, or a direct copy).
   - It is git-ignored on purpose, holds your secret keys, and is **not** in the repo.
   - Never paste it into chat or commit it.

## 2. On the NEW laptop
1. Install Node 22 LTS and Git, plus Claude Code.
2. Clone the repo and check out the branch:
   ```
   git clone https://github.com/Harshasr42/Rahasya.git C:\dev\label-padho
   cd C:\dev\label-padho
   git checkout final-build
   ```
   Using the same path keeps Claude's memory folder name identical.
3. Put the copied `.env.local` into `C:\dev\label-padho\app\`. It needs these names; empty ones are fine for now:
   - `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, `SUPABASE_SERVICE_ROLE_KEY`
   - `GEMINI_API_KEY`, `GEMINI_MODEL`, `ANTHROPIC_API_KEY`, `EXTRACT_MODEL`
   - `NEXT_PUBLIC_TURNSTILE_SITE_KEY`, `TURNSTILE_SECRET_KEY`
   - `OFF_CONTACT_EMAIL`, `OFF_BASE_URL`
   - `SARVAM_API_KEY`
   - `WHATSAPP_TOKEN`, `WHATSAPP_PHONE_NUMBER_ID`, `WHATSAPP_APP_SECRET`, `WHATSAPP_VERIFY_TOKEN`, `WHATSAPP_GRAPH_VERSION`
4. Install:
   ```
   cd app
   npm ci
   npx playwright install chromium
   ```
5. Restore Claude's project memory (what Claude knows about this project and how you like to work):
   ```
   mkdir "%USERPROFILE%\.claude\projects\C--dev-label-padho\memory"
   copy ..\planning\claude-global-backup\project-memory\*.md "%USERPROFILE%\.claude\projects\C--dev-label-padho\memory\"
   ```
   - The folder name is your project path with `:` and `\` turned into `-`. If you cloned somewhere else, adjust it to match.
   - The global skills, agents and settings backup is in `planning/claude-global-backup/` (from the earlier handoff). Copy them into `%USERPROFILE%\.claude\` the same way if you want them.
6. Quick check that everything works:
   ```
   npm run typecheck && npm test && npm run lint && npm run build
   ```
   - Expected: about 430 unit tests passing and a clean build.
   - E2E (optional): `npx playwright test --grep "@journey|@family|@ab" --project m412`.

## 3. Start the new chat with this prompt
```
RAHASYA Final Build — continue. Work in C:\dev\label-padho\app on branch final-build.
Read first: app/docs/HANDOFF.md, app/docs/FINAL-BUILD-PLAN.md (binding spec), app/docs/PHASE-A-REPORT.md,
PHASE-B-REPORT.md, PHASE-C-REPORT.md, app/ISSUES.md, app/tests/SCENARIOS.md.
Rules: fast mode, lean verification (targeted tests per change, full gate once per feature group),
Kannada parked, no push/deploy/migrations/merge/paid calls without my OK.
Next: finish Phase B (Saved offline in IndexedDB; label intelligence: 4-state allergen/diet alerts,
ingredient decoder, teaspoons; PWA last), then Phase D rest (Retail Connect checklist S1/S2/S3/S5,
share links 0004 dry-run only, Rahasya Connect), then Phase E (Capacitor Android app, security, full regression,
FINAL-REPORT). Tell me when each phase is done.
```

## 4. Where things stand
| Phase | State |
|---|---|
| A: Foundation and redesign | ✅ Done. Report: `PHASE-A-REPORT.md` |
| C: Family Lens | ✅ Done, on the device only. Report: `PHASE-C-REPORT.md` |
| B: Understand, Compare, Remember | 🟡 "Why this?" ✅ · two-product A/B compare ✅ · Saved offline ⬜ · label intelligence ⬜ · PWA ⬜ |
| D: Retail, AI, WhatsApp, Kannada | 🟡 AI bill summary ✅ · picture card + share ✅ · WhatsApp voice assistant built (**not live**; needs keys) · Kannada switch parked · Retail checklist ⬜ · share links 0004 ⬜ · Rahasya Connect ⬜ |
| E: Mobile app, go-live, regression | ⬜ Not started |

**Waiting on you:**
- the Sarvam key;
- the Meta WhatsApp test number, token, app secret and verify token;
- an OK to make live Gemini calls;
- approvals for migrations 0002 → 0003 → 0004, the Vercel deploy and the merge to main;
- real phones (Android and iPhone);
- real label photos;
- a Kannada reviewer.

**Commits on `final-build` (newest last):**
- `b7c2dbb` A
- `49094b8` C
- `591ab79` Why this
- `9235076` bill insights
- `c91f3c7` bill card
- `316ce45` WhatsApp
- `25bc7f8` Kannada (parked)
- `a60a874` A/B compare
- then this handoff commit
