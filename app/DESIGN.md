# Design System: RAHASYA (light, Phase A — short version)

**Feel:** calm, light, legible. Ivory ground, white cards with soft shadows and 1px lines, charcoal ink, one leaf-green action colour, saffron used only as a highlight. No glows, glass, noise or heavy black borders. Every screen: **one result → one plain sentence → one action → details collapsed.**

## Tokens (`src/app/globals.css` `@theme`)
| Token | Value | Use |
|---|---|---|
| `bg` | #FBF8F1 | Page ground |
| `muted` | #F3EEE3 | Skeletons, quiet fills, disabled |
| `surface` | #FFFFFF | Cards, sheets, nav |
| `ink` / `ink-2` / `ink-3` | #1E2421 / #454D48 / #5F6862 | Text (all ≥ 4.5:1 on bg and surface) |
| `line` / `line-strong` | #E7E1D6 / #CFC6B5 | Dividers / input + secondary-button borders |
| `primary` (+ `-ink`, `-wash`) | #1F7A4D (#17603C, #E7F2EA) | Main actions, active tab, selected chip. **Text on primary is always white** (enforced in CSS) |
| `accent` (+ `-ink`, `-wash`) | #F28C28 (#94500C, #FDEEDC) | Highlights only: sample badge, scan line |
| `info` / `danger` (+ `-wash`) | #2B5C8A / #B3261E | Notes / errors and "needs review" |
| `ok` / `caution` / `over` (+ `-wash`) | #2E7D4F / #9A5B00 / #B3261E | **Family Lens only**: progress against a member's own reference, always with icon + words + % |

Type: Bricolage Grotesque (headings, every number, tabular lining figures) + Atkinson Hyperlegible Next (body, 17px). Radii: 12px controls, 16px cards, 24px sheets, pills for chips. Targets ≥ 44px; actions 48px.

## Components (`src/components/ui.tsx`)
BottomNav (Scan · Compare · Family · Saved · More), Header (wordmark or back link + sample badge), Page, Card, NavRow, Button (primary/secondary/ghost/ink/danger), TextField, StatusPill, StateChip, Tag, EvidenceStamp, Expander, Sheet (spring + drag-to-dismiss), ConfirmDialog (focus trap, before any delete), ErrorState (plain sentence + next step), EmptyState, Skeleton, Toast, Alert, AnimatedNumber.

## Motion
View Transitions for page changes (React `<ViewTransition default="page">`), 300–400ms ease-out rises, skeletons sized to content, GSAP count-ups, spring sheets. Transforms and opacity only. `prefers-reduced-motion` turns all of it off (CSS + GSAP check).

## Rules
No health score, grade or colour that judges food. Status is never colour alone. Missing is never 0. Every string from `src/messages/en.json`. Sample data always wears "Sample — not live".
