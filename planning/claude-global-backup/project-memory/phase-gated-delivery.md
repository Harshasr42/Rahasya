---
name: phase-gated-delivery
description: "Final build runs phases back to back (no approval stop between phases); 'fast mode' = essentials only; stop only for migrations/deploy/merge, credentials, or cost"
metadata:
  type: feedback
---

For the RAHASYA final build (plan in app/docs/FINAL-BUILD-PLAN.md, phases A–E), phases run back to back with no approval stop between them. This replaces the older rule of stopping after every phase. On 2026-12-06 the user asked for **fast mode**: essentials only, short docs, people/phone checks marked pending, and the judges' four requirements first.

**Why:** time pressure after Round 2; the user wants the judges' requirements reliable before extras.

**How to apply:**
- Stop only for: running migrations, a production deploy, merging into main, missing credentials, anything that costs money.
- Each phase: baseline → work → typecheck/tests/lint/build/secret scan/relevant E2E → TRACEABILITY.md (measured numbers only) → commit on final-build → docs/PHASE-<X>-REPORT.md → update memory.
- Never push, deploy or run migrations without explicit approval. OFF needs OFF_CONTACT_EMAIL, which the user sets.

Related: [[round2-handoff-state]], [[product-name-rahasya]]
