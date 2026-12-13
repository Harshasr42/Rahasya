# Trust Engine + Family Insight — plan (owner-approved 2026-12-13)

## Status (update at the end of every step)
- Step 0 compile fix: DONE (usage.ts no-op stub; compareHistory comparisonId type widened). Not committed.
- Step 2 T2 + F1: DONE, APPROVED by owner 2026-12-13 (docs/STEP-2-REPORT.md). Committed f9b17fe.
- Step 3 T3 engine + F3: DONE, APPROVED by owner 2026-12-13 (docs/STEP-3-REPORT.md). Committed.
- Step 4 T1 + migration 0008 (dry run) + F2 + T3 UI (claim check in Details, pre-filled misleading_claim concern, @claims E2E): DONE, APPROVED by owner 2026-12-13 (docs/STEP-4-REPORT.md). Committed. 0008 NOT applied; the app uses its columns only with SCANS_PACK_COLUMNS=1.
- Step 5 T5 gold-set tooling + offline scoring, and T4 second read: DONE, APPROVED by owner 2026-12-13 (docs/STEP-5-REPORT.md). Committed. The paid T5 run is NOT done: it needs 30–50 owner packets in testdata/labels/ and an explicit paid-run OK (N packets = N calls).
- Step 6 F4 weekly observations + T6 trust line: DONE, awaiting owner review (docs/STEP-6-REPORT.md). Not committed. Full gate + E2E (@journey|@family|@fit|@claims, m412) green. Open: Family-tab catalogue call (privacy decision), kn strings for native review.
- Next: no step 7 in this plan. After approval: commit step 6 (on OK), the paid T5 run (needs packets + OK), and the owner decisions in STEP-5/6 reports.

## Scope lock
Only Track 1 (accurate data from any packet) and Track 2 (family insight). Out of scope: Phase B analytics (only the
no-op `src/lib/usage.ts` stub), go-live (migrations applied, 0007 staging, deploy, Android device tests), Kannada
(add kn keys only so the parity test passes; flag them for native review), retail, the F3 life-stage field, F5 AI wording.

## Guiding rule
The AI only copies text from the label. Deterministic code makes every judgement. Every number shown carries its
source and formula. Never "safe"; "nothing found in the label information". No scores.

## Definition of done
Any product, ≤ 3 taps from Scan, gives a clean result:
- Known barcode → /product shows trust line, per-member card, portion amounts with sources; allergen/diet from real ingredients.
- Unknown barcode or no barcode → 3 photos (table, ingredients, front); nutrition, ingredients, allergen statement, veg mark, claims read; doubtful fields marked "check", never guessed; user confirms → same result screen.
- Bad photo → plain retake message naming which photo; no values.
- Label contradicts itself → "Check the packet" with the exact printed values in Details; top card says "Check".
- Family (child, allergy, diet, sodium limit) → one row per member: Avoid / Check / Fits, one reason, today-so-far + this portion vs own cited limit.
- Weekly → Family tab shows which products drove each member's intake, plus one swap.
Proof: E2E per journey (stubbed provider), T5 accuracy report vs release gate, screenshots + axe.

## Track 1 — Trust Engine
- **T1 Full packet**: extend `ExtractionToolOutputZ` (src/contracts/index.ts) with nullable copy-only `ingredients_text`, `allergen_statement`, `may_contain_statement`, `veg_mark` (green/brown/none/unreadable), `claims[]`, `best_before`/`mfg_date`, each with a legible flag. PROMPT_VERSION → P2. `/api/extract` takes up to 3 images in one model call (quota 1/scan). Map in nutrition/extraction.ts, store on scan (migration 0008 nullable text columns, dry run only). Feed into allergenAlerts/dietAlert and checkSanity's `label` input. Files: contracts/{index,entry}.ts, lib/extractPrompt.ts, lib/{claude,gemini}.ts, api/extract/route.ts, nutrition/extraction.ts, lib/scanRows.ts, app/scan/ capture UI.
- **T2 Cross-checks** (nutrition/sanity.ts → SANITY_V2): columns_disagree, energy_units_disagree, salt_sodium_disagree, net_vs_serving_impossible, allergen statement vs ingredients (both directions), veg_mark_conflict (terms from data/refs/dietTerms.ts). Phrases like "cocoa butter", "coconut milk" are not dairy.
- **T3 Claim check**: src/nutrition/claims.ts + src/data/refs/claimRules.ts; FSSAI (Advertising and Claims) Regulations 2018 thresholds entered only after reading the regulation text, each cited; unverifiable numbers left out. States consistent / does_not_match_label / cannot_check. Mismatch offers a pre-filled Rahasya Connect `misleading_claim` concern.
- **T4 Second read**: only for T2-flagged or needs_review fields; re-ask just those fields; disagreement → "needs your verification". Max 1 extra call/scan, counts toward quota. Files: lib/extractor.ts, api/extract/route.ts.
- **T5 Eval**: testdata/labels/ (30–50 real Indian packets + truth.json), scripts/eval-extract.mjs (paid, owner OK only) → docs/EXTRACTION-ACCURACY.md. Gate: 0 invented values, ≥ 95 % exact match core nutrients, ≥ 98 % allergen recall.
- **T6 Trust line** at top of /product: identity (exact barcode / you confirmed / unconfirmed), basis (your packet / OFF / community-agreed), checks (N passed, M to check). Reuse trust/engine.ts, fieldValidation.ts, sanity.ts. FSSAI licence: 14-digit format check only.

## Track 2 — Family insight
- **F1** src/family/productFit.ts: product + member → Avoid (allergen present/may_contain, diet doesn't fit) / Check (insufficient info, suspicious data, focus nutrient high per portion vs own limit) / Fits ("nothing found in the label information"). Compact card at top of /product and in Calculate Portion, one row per member. Reuse LabelIntel logic and familyLens.
- **F2** today-so-far + this portion vs member's own limit with citation (dayTotals + resolveReference). Nothing shown without a reference.
- **F3** child flags from ingredients/statements: high-intensity sweeteners (INS 950/951/955…), caffeine, added sugar for under-2s, the label's own "not recommended for children/pregnant women". Cited refs in src/data/refs/, verified before entry.
- **F4** observations.ts: top contributors, days over own limit, logged "check the packet" products, one swap via alternatives.ts.

## UI rules
No new tabs or routes. Each screen: one result → one sentence → one next action → details collapsed. Product page top ≤ 2 blocks (trust line, "Who is this for?" card); everything else in collapsed Details. Show only what applies. One word set: Avoid / Check / Fits; Matches / Check the packet. Existing design tokens only. Tap targets ≥ 44 px, keyboard reachable, no dead ends. Per UI step: screenshots 360/412/1366 in testdata/visual-qa/, axe 0 serious/critical, no horizontal overflow, extend visual.spec.ts, run 21st `check` on changed components.

## Verification
Per step: targeted `npx vitest run <file>` + `npm run typecheck`. After steps 2–3 and after 4–6: full gate once, then `npm run build:e2e` + `npx playwright test --grep "@journey|@family|@fit|@claims" --project m412`. Each step ends with a short report in docs/. Nothing committed, migrated or sent to a paid API without owner approval.
