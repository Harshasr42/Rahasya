# Step 4 report — T1 full packet + migration 0008 (dry run) + F2 + T3 UI (2026-12-13)

No new regulatory numbers in this step. The claim limits and citations are the verified Step 3 rows
(`src/data/refs/claimRules.ts`), and F2 uses the existing `resolveReference` (WHO sodium citation or the member's own number).

## Built
### T1 — full packet in one model call
- **Contract** (`src/contracts/index.ts`): `ExtractionToolOutputZ.pack` holds copy-only `ingredients`,
  `allergen_statement`, `may_contain_statement`, `best_before` and `mfg_date`, each `{ text, legible }`, plus `veg_mark`
  (green/brown/none/unreadable) and `claims[]` (`{ text, legible }`). It is optional, so P1 outputs still parse.
  `PackTextZ` is the stored and shown form: an unreadable field becomes `null` and is listed in `unreadable`.
- **Prompt P2** (`src/lib/extractPrompt.ts`): photos are named (nutrition table / ingredients side / front). Text is
  copied word for word, never summarised or corrected. The rules say what each veg mark means and what counts as a claim.
- **Providers** (`claude.ts`, `gemini.ts`, `extractor.ts`): `extractLabel(images[])`. Each provider adds a strict `pack`
  schema. Up to 3 named images go in **one** model call.
- **`/api/extract`**: reads `image` (required), `image_ingredients` and `image_front` (optional). Each file is checked
  with `checkUpload`. Quota is still 1 per scan, and the log records the image count only. The response and the
  idempotent replay include `pack`.
- **Mapping** (`nutrition/extraction.ts`): `toPackText` drops illegible text, so nothing is guessed. `alertText` joins the
  ingredient list with the label's own allergen and may-contain statements. With no ingredient list it returns null, so
  a statement alone never reads as "nothing found".
- **Feeding**: `checkSanity(…, scan.pack)` turns on the statement and veg-mark checks from step 2.
  `productFit` gets `alertText(...)`. The scan state stores `pack` and sets `ingredients` from the packet.
- **Capture UI**: the 3 photo slots already existed. `ScanScreen` now sends the ingredients and front photos in the same
  request. Review Details shows a collapsed **"Also read from the packet"** card. A field that could not be read shows
  **"Check the packet"**.

### Migration 0008 (dry run only, NOT applied)
- `supabase/migrations/0008_scan_pack_text.sql`: nullable `ingredients_text`, `allergen_statement`,
  `may_contain_statement`, `veg_mark` (check: green/brown/none), `claims text[]` (≤ 20), `best_before`, `mfg_date` and
  `pack_unreadable text[]` (known names only). There is no new policy; the existing scans RLS covers the new columns.
  Rollback: `supabase/rollback/0008_rollback.sql`.
- **Guard**: the app writes and reads these columns only when **`SCANS_PACK_COLUMNS=1`** (`scanRows.ts`: `packStored`,
  `scanCols`). The live database keeps working before 0008 is applied; until then the packet text reaches the user in
  the extract response only. A stored packet text that comes back on reopen is checked with zod and dropped if it is bad.
- `supabase/checks/pglite-0008.mjs`: in-memory PGlite, never Supabase.

### F2 — today so far + this portion vs own cited limit
- `limitLines(member, amounts, today)` in `family/productFit.ts`: one line only per nutrient that has a reference.
  A portion the label does not give stays `null`, never 0. Only a limit can be "over"; a target cannot.
- The "personal targets" panel in Calculate Portion now shows `today + portion = total / limit (%)`, or "This portion: X.
  Nothing logged today.", plus **"Source: …"** (the WHO citation with its version, or "own limit"). It also shows the
  formula for derived values. Over-limit rows are red.

### T3 UI — claim check in collapsed details
- `ClaimCheck` (`components/PackDetails.tsx`) on the product page: a heading, one summary sentence, and the rows behind
  "See each claim (n)". Each row shows the printed claim and **Matches / Check the packet / Can't check**. It gives one
  sentence with the printed value and the regulation's limit, or the reason it can't be checked, plus
  **Source: FSSAI (Advertising and Claims) Regulations, 2018, Schedule I, …** (`claimCitation`).
- A mismatch offers **"Report this claim"**. It opens Rahasya Connect (new optional `preset`) at the
  `misleading_claim` explanation, with an editable concern text filled in (claim, printed value, limit, citation).
  Nothing is sent automatically.
- Sample fixtures: `clear` claims "Low fat" (20 g fat/100 g, so it does not match) and "Source of protein" (no rule, so
  it can't be checked). `partial` has unreadable ingredients and a green veg mark.

### Messages
`pack.*`, `claims.*` and `fit.f2.*` are in en and kn. **The Kannada needs a native review** (written by the assistant).

## Product page note
The claim card sits below the "Who is this for?" card. It is a heading plus one sentence, and its rows stay collapsed.
Please confirm this placement meets the "top ≤ 2 blocks" rule. Otherwise it can move inside an existing Details expander.

## Verification (exact)
- `npx vitest related --run` over all changed files: **43 files, 456 passed**.
- `npx vitest run src/messages/parity.test.ts src/copy.test.ts`: **88 passed**.
- `npm run typecheck`: 0 errors.
- `npx eslint` on the changed files: 0 errors, 1 warning (`src/lib/camera.test.ts:112`, not changed in this step).
- 0008 dry run (`node pglite-0008.mjs`, PGlite 0.3 in the session scratchpad): **11/11 PASS**. It applies on
  0001→0007 and re-runs cleanly. Old scans keep NULL. A full row is accepted. A bad veg mark, an unknown unreadable name
  and more than 20 claims are refused. Another household can't read the text. Rollback works and 0008 re-applies after it.
- `npm run build:e2e`: succeeded.
- `npx playwright test --grep "@claims" --project m412`:
  - First run: 2 passed, 1 failed (CL-03 test bug: a second tap on the member cleared the choice).
  - Final run after the test fix: **3 passed**.
- Visual "claim check (expanded) and member targets" test at m360/m412/d1366: **3 passed** (axe 0 serious/critical, no
  horizontal overflow). Screenshots are in `testdata/visual-qa/{m360,m412,d1366}/product-claim-check.png` and
  `product-member-targets.png`.
- 21st `check` on PackDetails and the Targets rows: 0 findings.

## Not run
- Full gate (`npm test` whole suite, `npm run lint` whole project, `npm run build`): the plan runs it after steps 4–6.
- `@journey|@family|@fit` E2E and the rest of `@visual`: also after steps 4–6.
- Any real model call. P2 has not been tried on a real packet: that needs owner photos and a paid-run OK (T5, step 5).
- Migration 0008 on Supabase (staging or production): not applied.
