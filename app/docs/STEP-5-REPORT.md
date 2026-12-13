# Step 5 report — T5 gold set + eval tooling, T4 second read (2026-12-13)

No regulatory numbers were added in this step. The eval's "core nutrients" list is this report's own choice and is labelled
that way. The gate numbers come from the plan (T5).

## Built
### T5 — gold set and offline scoring (the paid run is NOT done)
- **`testdata/labels/`**: `README.md` (folder layout, photo rules, how to write the truth, commands) and an empty
  `truth.json` (`{ "version": 1, "packets": [] }`). Each packet goes in `testdata/labels/<id>/`: `nutrition.*` is
  required; `ingredients.*` and `front.*` are optional.
- **`src/eval/truth.ts`**: zod `TruthFileZ`. Ids are safe folder names. Nutrient ids, bases and units come from the app's
  contracts. Allergen groups must be keys of `ALLERGEN_TERMS`. Ids must be unique, and a row may not repeat for the same
  column and unit. Only printed rows are listed.
- **`src/eval/score.ts`**: pure scoring on stored outputs. It runs each output through the app's own `mapExtraction`
  (which drops illegible values), then `alertText` → `allergenAlerts`. So it scores what a user would see.
  - exact (same column and unit, equal as a decimal) / wrong / missed / **invented** (a value the app shows in a column
    and unit the label does not print)
  - allergen recall (a group counts when the app says present or may contain), claim recall, veg mark
  - `summarize` gate: ≥ 30 packets, 0 invented, ≥ 95 % core exact, ≥ 98 % allergen recall. Nothing to measure means
    FAIL, never PASS.
  - `renderReport` → `docs/EXTRACTION-ACCURACY.md`, which lists each problem packet so it can be checked against its photo.
- **`scripts/eval-extract.mjs`**: three modes.
  - `plan` (free): checks truth.json and the photos (with the same `checkUpload` as `/api/extract`) and prints the exact
    call count.
  - `run --paid-ok` (paid): refuses to start without the flag. It makes one call per packet with all of that packet's
    photos, and no second reads. Each output is stored in `runs/<runId>/` without image bytes, then scored.
  - `score [runId]` (free, offline).
  It uses the app's own provider, prompt (P2) and mapping. Node 22's built-in type stripping plus `scripts/ts-hooks.mjs`
  (`@/` alias, `.ts` extension, `react-server` condition) runs the TypeScript, so **no new dependency** was added.
  `EVAL_LABELS_DIR` points it at another folder (only for testing the script; the report then goes there).

### T4 — second read (max 1 extra call per scan, counts toward quota)
- **`src/nutrition/secondRead.ts`** (pure):
  - `secondReadTargets` returns the rows behind T2 findings plus the `needs_review` rows. Statement and veg-mark
    findings have no table rows, so they don't trigger a call.
  - `applySecondRead` compares only those rows, by nutrient, column and unit. If the reads agree, the row stays exactly as
    first read; it is never upgraded. If they disagree, the row becomes `needs_review` and keeps the first value. Confirm
    accepts only `awaiting_confirmation` rows, so the user has to verify it. A row the first read had no value for, but
    the second read did, becomes `not_readable`: the second value is never taken. A second read that can't see the table
    marks every target.
- **Providers**: `extractLabel(images, focus?)`. With `focus`, the closing instruction names only those rows, by nutrient
  id (never label text). The reply schema doesn't change. The first-read prompt text is byte-identical to before.
- **`/api/extract`**: after mapping, it runs `checkSanity`, then makes at most one second read when there are targets.
  It calls `use_ai_quota` again first. With no quota, or if the second call fails, it keeps the first read and reports the
  skip. The response gains an optional
  `secondRead: { status: "done", agreed, disagreed } | { status: "skipped", reason: "quota"|"provider", fields }`.
  The log records the row count only. `maxDuration` went from 30 to 60 s (two calls, each within the provider's own
  ≤ 25 s budget).
- **UI**: no change. A disagreed row shows as the existing "Needs review" state, which must be fixed before confirming.
  No new messages, so there is no Kannada in this step.

## Owner decisions needed
1. **Paid eval run**: please add 30–50 packets (photos plus truth, see `testdata/labels/README.md`) and give an explicit
   paid-run OK. A run makes **exactly one model call per packet** (N packets = N calls). With the Anthropic provider
   (`maxRetries: 0`) that is N billed calls. If `GEMINI_API_KEY` + `GEMINI_MODEL` are set, the app uses Gemini, which
   retries an overloaded or timed-out call on the next model: **up to 4 attempts per packet**. `plan` prints which
   provider is active.
2. The `secondRead` result is in the API response but not shown as its own sentence. Should Review show "Read twice: the
   reads disagree. Please check this value against the packet" on disagreed rows? That would be a UI and messages change
   (en + kn).
3. `maxDuration = 60` on `/api/extract`: please confirm the hosting plan allows 60 s (`/api/whatsapp/webhook` already uses 60).

## Verification (exact)
- `npx vitest related --run` over the changed source files: **5 files, 58 passed**. The new tests:
  - `secondRead.test.ts`: 9 tests
  - 6 T4 route tests in `scanRoutes.test.ts`
  - 1 focused-prompt test in `gemini.test.ts`
- `npx vitest run src/eval`: **14 passed** (re-run after the lint fix).
- `npm run typecheck`: 0 errors.
- `npx eslint` on all changed files: 0 errors, 0 warnings (after fixing 2 warnings in `score.ts`).
- Script, offline, with no keys loaded:
  - `plan` on the empty truth.json: 0 packets, 0 calls, exit 0.
  - `run` without `--paid-ok`: refused, exit 1.
  - `score` with no runs: clear error, exit 1.
  - A synthetic 1-packet gold set plus a stored fake run in the session scratchpad: `plan` passed the photo check;
    `score` wrote a report that correctly flagged the misread sodium (40 vs 400) and the < 30 packets → FAIL.
  - A path-like run id (`../../x`) was refused.

## Not run
- **The paid eval** (no packets, no OK). `docs/EXTRACTION-ACCURACY.md` doesn't exist yet. Prompt P2 and the second read
  have still not been tried on a real packet or a real model.
- Full gate (`npm test`, `npm run lint`, `npm run build`) and the E2E: the plan runs them after steps 4–6.
- `claude.ts` second-read wording has no unit test of its own (the Claude SDK isn't mocked anywhere). The shared
  `secondReadText` is tested through `gemini.test.ts`.
