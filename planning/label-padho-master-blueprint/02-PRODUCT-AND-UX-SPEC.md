# 02 — Product and UX Specification

> **Owner:** Face. Backup: Brain.
> **Status:** Planned. No screen is built or tested yet.
> **Use it for:** the 3 P0 screens, every state each screen can be in, and the exact user-facing wording.
> **Depends on:** 03 (states, statuses, engine), 04 (alternatives, Rahasya), 06 (consent), 07 (TC-UX, TC-COPY).
> **Last updated:** 2026-12-05.

## 1. Principles

- **Three screens, no login screen**, no extra pages and no repeated confirmations.
- **Simple main view, depth on tap.** Provenance and maths live in expanders.
- **Words, not scores.** Extraction states and evidence statuses always use the full wording from doc 03 §2–§3. No health score, no confidence percentage, no generic "Verified" badge.
- **Missing is never 0.** A missing value shows its reason.
- **Declared vs calculated are visibly different:** a "printed" tag vs a "calculated" tag.

## 2. Screen 1 — Scan & Confirm

**Layout:** camera button → preview with a "keep it straight" overlay → rows.

Each row shows:
- the printed name (as printed);
- the value + unit + basis (e.g. "12 g per 30 g serving");
- the source (e.g. "From your photo");
- an **extraction-state chip**.

| Chip | Meaning | Action |
|---|---|---|
| Awaiting confirmation | Extracted, not yet checked by the user | Tap to confirm or edit |
| Needs review | Failed a validation rule (doc 03 §6) | Must be confirmed or corrected before any maths |
| Corrected by user | The user changed the value | — |
| Not readable | The model reported it illegible | "Retake to fill these" / "Enter manually" |
| Not declared | Not printed on the pack | — (shown as a reason, never 0) |

**Buttons:** "Confirm all shown values" (only enabled when no row is *Needs review*), then **Continue**.

**Photo notice (always visible under the camera button):** "Your photo is sent to our AI provider to read the label and is not saved by Label Padho."

### States

| State | What the user sees |
|---|---|
| Idle | Camera button + photo notice |
| Client check failed | The exact message: *"The image isn't clear enough to read. Please retake the photo. Keep the packet steady, improve the lighting and make sure the nutrition table is clearly visible."* + a specific hint (blurry / too dark / glare / tilted / move closer) + primary **Retake photo** |
| Uploading / extracting | Progress ("Reading the label…"); cancel |
| LLM gate: unreadable or no table | Same retake message; **no values shown** |
| Partial | Readable rows + *Not readable* rows with "Retake to fill these" |
| Repeated failure (≥ 2 retakes) | Three choices: Retake / Upload another image / Enter values manually |
| Extraction failed (API error or > 15 s) | "We couldn't read the label right now." Retry; nothing is invented. In the demo only: a disclosed fixture with the badge |
| Missing field | The row shows the reason (Not declared / Not readable / Not extracted / Not applicable) |

## 3. Screen 2 — Understand Your Family

**Banner (always on screen):** *"Compare possible portions for each family member. Nothing is recorded as eaten."*

**Per person (consented profiles only):**
- A **portion stepper** in units the pack supports:
  - **pieces** only if the pack declares pieces per serving or a piece weight, or the team measured it ("measured by team");
  - otherwise **servings** (e.g. 1 / 0.5 / 1.5) or **grams/millilitres** matching the basis.
- **Absolute amounts**, always shown: e.g. "Total sugars 18.0 g", "Sodium 147 mg".
- **% of target**, only if that adult entered a target with a unit and time basis, labelled *"Your own target — not verified by Label Padho"*.

**Rows that can't be calculated** show "Can't calculate: [reason]" (e.g. "basis unclear", "unit mismatch", "serving size unknown").

**"How was this calculated?" (expander on every calculated row):**
1. Printed value + unit + basis (e.g. "12 g per 30 g serving, printed")
2. Portion (e.g. "45 g")
3. Formula (e.g. "12 × 45 ÷ 30", formula F1)
4. Unrounded result (e.g. "18") and displayed result (e.g. "18.0 g", rounding R1)
5. Source and evidence status (exact wording from doc 03 §2)

**"Why should I trust these numbers?" (expander):** doc 03 §8, items 1–6. This includes the line: "Label Padho does not have an official FSSAI product-level nutrition verification database. FSSAI has not verified these values."

**Profiles & consent sheet** (opened from a small "Family" button; not a separate page):
- Add profile (display name only) → **that adult** taps "I am [name], I agree to [scopes]".
- Status per profile: Consented / Pending / Withdrawn. Pending profiles are not shown in the lens (enforced server-side).
- "Withdraw" works immediately.
- Demo personas carry the label "Illustrative persona".
- Notice: "This household lives on this device. If you clear your browser or change device, it can't be recovered."

### States
Loading · no consented profiles ("Add a family member to compare portions") · calculation blocked (row-level reason) · fixture badge.

## 4. Screen 3 — Choose Better

- The original vs the alternative at a **comparable portion** (same grams or ml).
- The card follows the doc 04 §6 template: advantage + trade-off(s) + evidence status + date + allergens (as declared / not available).
- **Save to shopping list:** one tap, with the toast "Saved to your list".

### States
| State | What the user sees |
|---|---|
| Eligible alternative | The card as above |
| No eligible alternative | *"No verified better-fit alternative is currently available."* |
| Stale record (P1) | "Last checked [date]" |
| Fixture | "Sample — not live" badge |

## 5. Rahasya Connect (product details → "Report a concern")

P0 minimum: the link **"Report a concern on FSSAI's portal"** + the disclaimer *"Label Padho helps you prepare. You submit on the official portal; FSSAI and the authorities handle the complaint."*

The P0-late panel follows doc 04 §8, one step per sheet, with **Cancel on every step**:
1. **Gate:** "I just don't want this ingredient or nutrient" → nutrition explanation + alternatives. "I suspect something is wrong" → continue.
2. **Category** (header: "Label Padho categories — the official form may use different ones").
3. **Neutral explanation.**
4. **Evidence checklist.**
5. **Summary review** (confirmed fields only; missing fields show "not available") → **Copy summary**.
6. **Before the link:** the portal-landing explanation, the FBO-first routing caveat, and "attach your photos and bill directly on the portal".
7. **Open official FSSAI Food Safety Connect.** The strongest state shown afterwards is **"Portal opened"**. There is never a "submitted" or "resolved" state.

## 6. Minimal Kannada UI (P0-conditional, T-27)

The 7 core strings are added at T+6:30 **only if G2 is green**; otherwise they are the first P1 item. A native speaker reviews them before display.

| Key | English | Kannada |
|---|---|---|
| `scan` | Scan food | (native-speaker reviewed) |
| `nutrition` | Nutrition information | (native-speaker reviewed) |
| `perServing` | Per serving | (native-speaker reviewed) |
| `familyCompare` | Family comparison | (native-speaker reviewed) |
| `whyTrust` | Why trust these numbers? | (native-speaker reviewed) |
| `betterFit` | Better-fit alternative | (native-speaker reviewed) |
| `saveList` | Save to shopping list | (native-speaker reviewed) |

Kannada text is not drafted in these docs, to avoid unreviewed translations. The toggle is EN ↔ KN on all 3 screens. Untranslated strings fall back to English.

## 7. Fixture mode

`?fixture=` loads one of 3 fixtures (clear / partial / unreadable). A persistent badge **"Sample — not live"** is shown on every screen derived from a fixture. In a demo, it is also said aloud.

## 8. Accessibility (NFR-05)

- Tap targets ≥ 44 px; body text ≥ 16 px; AA contrast.
- Chips carry text, not colour alone.
- Expanders are `<button aria-expanded>`; the retake message is announced (`role="alert"`).
- Numbers use tabular figures; units are always written out.

## 9. Copy rules (TC-COPY-01)

| Never | Use |
|---|---|
| Verified / AI-verified / FSSAI-verified | The exact evidence status (doc 03 §2) |
| Safe / unsafe / bad / dangerous | Higher / lower in [nutrient] for the selected goal |
| Confidence 92% | The extraction-state chip |
| Submitted / resolved | Portal opened |
| You ate | Possible portion |
| 0 g (for missing) | Not declared / Not readable / Not extracted / Not applicable |
