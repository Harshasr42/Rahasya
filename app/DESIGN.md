---
name: RAHASYA
description: A nutrition-panel ledger on unbleached paper that decodes a packet's label into per-person grams, with one turmeric accent.
colors:
  paper: "#fbf7ee"
  paper-2: "#f3ecdc"
  card: "#fffdf8"
  ink: "#14120f"
  ink-2: "#3f3a33"
  ink-3: "#635c50"
  hair: "#d8cdb8"
  turmeric: "#e3a008"
  turmeric-deep: "#8a5d00"
  turmeric-wash: "#fbecc4"
  leaf: "#2f6b3a"
  leaf-wash: "#e2eedf"
  chilli: "#b42318"
  chilli-wash: "#fbe5e1"
  slate: "#3b4652"
typography:
  display:
    fontFamily: "Bricolage Grotesque, Atkinson Hyperlegible Next, system-ui, sans-serif"
    fontSize: "3.75rem"
    fontWeight: 800
    lineHeight: 1.05
    letterSpacing: "-0.02em"
  headline:
    fontFamily: "Bricolage Grotesque, Atkinson Hyperlegible Next, system-ui, sans-serif"
    fontSize: "2.25rem"
    fontWeight: 800
    lineHeight: 1.25
    letterSpacing: "-0.02em"
  title:
    fontFamily: "Bricolage Grotesque, Atkinson Hyperlegible Next, system-ui, sans-serif"
    fontSize: "1.25rem"
    fontWeight: 800
    letterSpacing: "-0.02em"
  body:
    fontFamily: "Atkinson Hyperlegible Next, system-ui, sans-serif"
    fontSize: "1.0625rem"
    fontWeight: 400
    lineHeight: 1.5
  numeral:
    fontFamily: "Bricolage Grotesque, Atkinson Hyperlegible Next, system-ui, sans-serif"
    fontSize: "1.875rem"
    fontWeight: 800
    lineHeight: 1
    letterSpacing: "-0.01em"
    fontFeature: "tnum, lnum"
  label:
    fontFamily: "Atkinson Hyperlegible Next, system-ui, sans-serif"
    fontSize: "0.8125rem"
    fontWeight: 700
  wordmark-kn:
    fontFamily: "Noto Sans Kannada, system-ui, sans-serif"
    fontSize: "1.25rem"
    fontWeight: 700
    lineHeight: 1
rounded:
  tag: "4px"
  stamp: "6px"
  mark: "10px"
  control: "12px"
  panel: "16px"
  sheet: "28px"
  pill: "9999px"
spacing:
  gutter: "16px"
  tap: "44px"
  action: "48px"
components:
  button-primary:
    backgroundColor: "{colors.turmeric}"
    textColor: "{colors.ink}"
    rounded: "{rounded.control}"
    padding: "8px 16px"
    height: "48px"
  button-ink:
    backgroundColor: "{colors.ink}"
    textColor: "{colors.paper}"
    rounded: "{rounded.control}"
    padding: "8px 16px"
    height: "48px"
  button-secondary:
    backgroundColor: "{colors.card}"
    textColor: "{colors.ink}"
    rounded: "{rounded.control}"
    padding: "8px 16px"
    height: "48px"
  button-primary-disabled:
    backgroundColor: "{colors.paper-2}"
    textColor: "{colors.ink-3}"
  chip-confirmed:
    backgroundColor: "{colors.leaf-wash}"
    textColor: "{colors.leaf}"
    rounded: "{rounded.pill}"
    padding: "2px 8px"
  chip-needs-review:
    backgroundColor: "{colors.chilli-wash}"
    textColor: "{colors.chilli}"
    rounded: "{rounded.pill}"
    padding: "2px 8px"
  chip-awaiting:
    backgroundColor: "{colors.turmeric-wash}"
    textColor: "{colors.ink}"
    rounded: "{rounded.pill}"
    padding: "2px 8px"
  chip-neutral:
    backgroundColor: "{colors.paper-2}"
    textColor: "{colors.ink-2}"
    rounded: "{rounded.pill}"
    padding: "2px 8px"
  tag:
    textColor: "{colors.ink}"
    rounded: "{rounded.tag}"
    padding: "1px 6px"
  evidence-stamp:
    textColor: "{colors.ink-2}"
    rounded: "{rounded.stamp}"
    padding: "2px 8px"
  alert:
    backgroundColor: "{colors.chilli-wash}"
    textColor: "{colors.ink}"
    rounded: "{rounded.panel}"
    padding: "12px"
  toast:
    backgroundColor: "{colors.ink}"
    textColor: "{colors.paper}"
    rounded: "{rounded.panel}"
    padding: "12px 16px"
  sample-badge:
    backgroundColor: "{colors.turmeric}"
    textColor: "{colors.ink}"
    rounded: "{rounded.pill}"
    padding: "4px 12px"
  chart-bar:
    backgroundColor: "{colors.slate}"
    rounded: "{rounded.pill}"
---

# Design System: RAHASYA

## Overview

**Creative North Star: "The Label, Decoded"**

RAHASYA borrows the physical Indian nutrition panel: a thick black bar heading each block, ruled rows, tabular figures, and a stamp for how well a value is evidenced. The ground is warm unbleached paper with a faint authored fibre texture, the type is deep ink, and a single turmeric accent is used as a committed field (the header note strip, active step and tab, the primary action, the sample badge, the scan beam), not as sprinkled highlight. Nothing is a soft gradient card, a ring, or a score.

The system is an operating tool for one task, deciding before buying, so density is moderate and structure comes from rules rather than shadow. Rows read like a ledger: a 6px or 2px ink rule opens a block, hairlines separate rows, numbers sit in Bricolage with tabular lining figures. Meaning is carried by words plus an icon plus a border, never by colour alone.

Product constraints that the visual system enforces: no health score and no colour-as-judgement; missing values show a stated reason, never 0; evidence statuses use their exact wording; sample data always wears the "Sample — not live" badge; all visible wording comes from `src/messages/en.json`.

**Key Characteristics:**
- Paper, ink, one turmeric field; rules instead of shadows
- Leaf green means confirmed and nothing else; chilli means needs review and nothing else
- Chart bars are neutral slate on a zero-based scale
- Every status is icon plus words plus border
- 44px minimum targets, 48px action buttons, 3px ink focus ring with turmeric halo

## Colors

Warm paper, near-black ink, one turmeric accent, and two reserved state colours.

### Primary
- **Turmeric** (#e3a008): the committed field. Header note strip, active step segment, active nutrient tab, primary button, sample badge, wordmark tile, scan beam, toast check disc, focus halo. Always carries ink text, never white.
- **Turmeric Deep** (#8a5d00): the text-safe turmeric; caret colour only.
- **Turmeric Wash** (#fbecc4): selection highlight, "awaiting confirmation" chip, person avatar discs.

### Secondary
- **Curry Leaf** (#2f6b3a) with **Leaf Wash** (#e2eedf): reserved for the "confirmed" state (user_confirmed chip) only.
- **Chilli** (#b42318) with **Chilli Wash** (#fbe5e1): reserved for "needs review" (needs_review chip and the Alert). It is not used for decoration or for nutrient values.

### Neutral
- **Unbleached Paper** (#fbf7ee): page ground, with a 5%-opacity fractal-noise fibre texture; also the theme colour.
- **Paper Shade** (#f3ecdc): skeletons, disabled fills, not-readable and not-declared chips.
- **Label Card** (#fffdf8): raised panels, secondary buttons, expander bodies.
- **Ink** (#14120f): text, 2px and 6px rules, borders, the ink button and toast.
- **Ink Soft** (#3f3a33) and **Ink Faint** (#635c50): secondary and tertiary text, step labels, scrollbar thumb.
- **Hairline** (#d8cdb8): 1px row dividers, inactive step segments, sheet grab handle.
- **Slate** (#3b4652): chart bars only.

### Named Rules
**The Reserved State Rule.** Leaf green appears only for confirmed; chilli only for needs review. If a surface wants green or red to mean good or bad, it is wrong.
**The Neutral Bar Rule.** Chart bars are slate, scaled from zero, one bar per person, with the printed number beside them. No colour ranks people or nutrients.
**The One Field Rule.** Turmeric is a filled field with ink text and an ink border, not a thin accent line or tinted glow.

## Typography

**Display Font:** Bricolage Grotesque (with Atkinson Hyperlegible Next, system-ui)
**Body Font:** Atkinson Hyperlegible Next (with system-ui)
**Wordmark Font:** Noto Sans Kannada (weights 500 and 700)

**Character:** A characterful grotesque for headings and every number, paired with a typeface built for legibility for running text. Kannada appears only in the wordmark tile and subtitle.

### Hierarchy
- **Display** (800, 2rem rising to 3rem at sm and 3.75rem at lg, 1.05): the home headline only.
- **Headline** (800, 1.875rem rising to 2.25rem at sm, tight): screen h1 on scan, family, choose.
- **Title** (800, 1.25rem): sheet titles and panel headings.
- **Body** (400, 1.0625rem, 1.5): all running text; secondary copy at 15px and 13px.
- **Numeral** (800, 1.5rem to 1.875rem, tabular lining figures, -0.01em): grams and milligrams via the `.num` class and AnimatedNumber.
- **Label** (700, 11px to 13px): Tag and EvidenceStamp set uppercase with 0.04em to 0.08em tracking as stamped status text; step labels at 13px.

### Named Rules
**The Tabular Rule.** Every quantity uses tabular lining figures so columns align like a printed panel.
**The Stamp Rule.** Uppercase tracked type is only for stamps that carry real status text (printed/calculated tags, evidence status), never for section lead-ins.

## Layout

Single-column mobile-first, content capped at `max-w-xl` (36rem) with a 16px gutter; the home page widens to a two-column hero at lg. Vertical rhythm is 4px-based with common steps at 8, 12, 16 and 24px. Rows are ruled, not boxed: a 6px ink rule (`.label-rule`) heads a block, a 2px rule (`.label-rule-thin`) heads a sub-block, 1px hairlines separate rows. The header is sticky with a 2px ink bottom border, a three-segment step rail (done ink, now turmeric and wider on mobile, todo hair) and an optional full-width turmeric note strip. Targets are at least 44px (`min-h-11`); action buttons 48px (`min-h-12`).

## Elevation & Depth

Flat and ruled by default; depth comes from 2px ink borders and tonal paper layers. Shadows exist in three places only, all soft and ink-tinted: the primary button (`0 8px 18px -10px rgb(20 18 15 / 0.55)`, reduced on press), the toast (`0 12px 30px -10px rgb(20 18 15 / 0.6)`) and the bottom sheet (`0 -20px 40px -20px rgb(20 18 15 / 0.5)`) over an ink 45% scrim. The header uses 95% paper with a 4px backdrop blur. The focus ring is a 3px ink outline with a 6px turmeric halo.

### Named Rules
**The Ruled-Not-Shadowed Rule.** Structure is drawn with rules and borders; shadows are for things that float (primary action, toast, sheet).

## Shapes

Rounded but firm, with a 2px ink border on almost every container. Pills (9999px) for chips, tabs, badge and chart bars; 12px for buttons; 16px for alerts, toasts and panels; 28px top corners on the sheet; 10px on the wordmark tile; 6px on stamps (tilted -1 degree, double border); 4px on printed/calculated tags. Chip borders are 1.5px.

## Components

### Buttons
- **Shape:** 12px radius, 48px minimum height, 16px horizontal padding, 16px bold text.
- **Primary:** turmeric fill, ink text, 2px ink border, soft ink shadow.
- **Ink:** ink fill, paper text. **Secondary:** card fill, ink text, 2px ink border. **Ghost:** ink text underlined in turmeric (2px, 4px offset).
- **Press:** scale 0.97 over 160ms with the out ease; disabled states drop to paper-shade fill, faint ink text, hairline border.

### Chips and Tags
- **State chip:** pill, 1.5px border, icon plus words. Confirmed is leaf on leaf-wash; needs review is chilli on chilli-wash; awaiting is ink on turmeric-wash; corrected is ink on card; not readable and not declared are faint ink on paper shade.
- **Tag:** 4px radius, ink border, uppercase 11px; filled (ink with paper text) marks calculated values, outline marks printed ones.
- **Evidence stamp:** 6px radius, double ink-2 border, tilted -1 degree, exact evidence-status wording.
- **Sample badge:** turmeric pill, 2px ink border, ink dot, "Sample — not live".

### Header and Step Rail
Wordmark tile (40px, turmeric, ink border, Kannada glyph ರ) with the Latin name tracked at 0.08em and the Kannada name beneath. The rail shows numbered steps; the current step is bold and wider.

### Signature: Family Lens Chart
Nutrient tabs (44px pills, turmeric when active) above one row per person: turmeric-wash initial disc, printed value in Bricolage numerals, and a slate pill bar that scales from zero (`transform-origin: left`, 700ms out ease). A missing value shows a stated reason, never a zero bar.

### Signature: Label Decode Hero
A ruled label panel where a turmeric beam sweeps (1.6s alternate) while rows resolve and fan out into person chips. The scan viewfinder uses corner brackets that breathe (2.4s). Both are gated by reduced motion.

### Other
Expander (aria-expanded, grid-rows reveal 300ms), Sheet (28px top radius, drawer ease 500ms, Escape closes), Toast (ink, 2.6s), Alert (chilli wash, role alert), AnimatedNumber (GSAP count to final text, instant under reduced motion). Icons are authored line SVGs on a 24px grid with a 2px round stroke in currentColor.

## Do's and Don'ts

### Do:
- **Do** use leaf (#2f6b3a) only for confirmed and chilli (#b42318) only for needs review, always with an icon and words.
- **Do** draw chart bars in slate (#3b4652) from a zero baseline and print the value beside each bar.
- **Do** show a stated reason where a value is missing; never render 0 for unknown.
- **Do** use the exact evidence-status wording and take every string from `src/messages/en.json`.
- **Do** put the "Sample — not live" badge in the header whenever data is sample data.
- **Do** keep targets at 44px minimum and honour `prefers-reduced-motion` in both CSS (1ms durations, beam hidden) and `gsap.matchMedia`.
- **Do** set numbers in Bricolage with tabular lining figures.

### Don't:
- **Don't** add a health score, ring, grade or any colour that ranks or judges food or people.
- **Don't** use turmeric as a thin accent line or tint; it is a filled field with ink text.
- **Don't** use white text on turmeric.
- **Don't** convey status by colour alone.
- **Don't** add decorative shadows to flat ruled surfaces.
