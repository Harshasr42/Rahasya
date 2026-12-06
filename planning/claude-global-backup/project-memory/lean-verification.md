---
name: lean-verification
description: User wants no unnecessary steps — run only targeted tests per change, full suite once per feature group; Kannada work parked for later
metadata:
  type: feedback
---

Don't run unnecessary steps (repeated full builds/E2E runs). Run the targeted unit/E2E tests for what changed; run the full gate once at the end of a feature group. Kannada (app strings, Listen) is parked until the user brings it back; focus on all other features first.

**Why:** the user interrupted a full rebuild + full E2E regression run on 2026-12-06 ("dont run unnecessary steps, lets keep this kannada afterwards, focus on all other features now").

**How to apply:** prefer `npx vitest run <path>` and `npx playwright test --grep <tag> --project m412`; rebuild only before E2E that needs new code; don't touch Kannada strings/UI until asked.

Related: [[phase-gated-delivery]], [[round2-handoff-state]]
