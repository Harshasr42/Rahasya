# RAHASYA — Project Guide

RAHASYA (ರಹಸ್ಯ) is a Kannada-first food-label understanding platform for Indian families. The product name is RAHASYA, not "Label Padho".

## Layout
- Git root: `C:\dev\label-padho`. Application code lives in `app/`.
- Stack: Next.js 16, React 19, TypeScript, Tailwind 4, Supabase, Capacitor (Android).
- `app/src/` application code; `app/tests/` Playwright e2e and `SCENARIOS.md`; `app/supabase/` migrations; `app/catalogue/`; `app/android/`.
- `app/docs/` holds the phase reports, `HANDOFF.md`, and `FINAL-BUILD-PLAN.md` (the binding spec).

## Commands (run from `app/`)
- Typecheck: `npm run typecheck`
- Unit tests: `npm test` (vitest)
- Lint: `npm run lint`
- Build: `npm run build`
- Full gate: typecheck + test + lint + build
- E2E: `npm run build:e2e`, then `npx playwright test --grep "@journey|@family|@ab" --project m412`

## Rules
1. Before writing Next.js code, read `app/AGENTS.md` and the guide in `app/node_modules/next/dist/docs/`. Next 16 APIs differ from what you may remember.
2. Read only the files a task needs. Do not scan the whole repo.
3. Use `app/docs/FINAL-BUILD-PLAN.md` as the spec. Do not go beyond it without asking.
4. Work phase by phase. At the end of each phase, stop, show the diff, and wait for approval.
5. Never commit, push, merge, reset, stash, deploy, run migrations, or make paid API calls without explicit approval.
6. Run the targeted test for each change. Run the full gate once per feature group, not after every edit.
7. Report test results exactly. If a check was not run, say so.
8. Never open, print, or commit `app/.env.local` or any key or token. Keys are read from the environment only.
9. Wrap I/O, database, and network calls in typed results or structured errors. Never swallow exceptions silently.
10. Validate external input at boundaries (zod).
11. Handle loading, success, and error states, and add tests for new logic.
12. Keep diffs minimal. Reuse existing utilities and patterns before adding new ones.
13. Sample mode stays guarded off in production. Do not remove that guard broadly.
14. Kannada work is parked. Do not start it unless asked.
15. Do not remove working features without approval.

## Status
Do not treat this file as the source of current status. Check `app/docs/HANDOFF.md` and the latest `app/docs/PHASE-*-REPORT.md` or `PHASE-*-HANDOFF.md`.
