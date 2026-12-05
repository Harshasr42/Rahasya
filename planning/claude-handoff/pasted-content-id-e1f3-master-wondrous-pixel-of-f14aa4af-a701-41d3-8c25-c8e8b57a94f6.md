# RAHASYA: "Espresso & Turmeric" premium dark UI pass (Round 2, presenting 9:30 pm, now ≈ 8:45)

## Context
You want a UI that impresses on its own. The inspiration pins (`Downloads\Design_Inspiration_Screenshots\pins`, 16
images) consistently show:
- dark, warm, premium food-app looks: espresso/chocolate backgrounds (#14100c–#2a1d14);
- glowing orange/amber accents and edge glows (Gcore "Inference at the Edge");
- large confident display type, glassy dark cards with soft borders, rich food imagery, pill chips.

RAHASYA's accent is already turmeric (#e3a008), so this direction fits the brand.

**Time box: about 25 minutes of build, 10 minutes of verification, then rehearsal.** No feature, data or logic
changes. All 244 tests must stay green.

## PRIORITY 1: demo on YOUR packs (Dairy Milk, Frooti, Boost), verified live 8:50 pm
| Pack | Barcode | Open Food Facts (live) | Demo role |
|---|---|---|---|
| Boost | 8909106018327 | ✅ complete: "Boost", 9 g sachet; 35 g sugar, 0.45 g sodium, 2.2 g sat fat, 7.5 g protein, 369 kcal per 100 g | **Live barcode → Quick View → Compare "More protein"**: Horlicks Lite 13.0 g, Horlicks Classic 11.0 g (4 eligible of 14 evaluated / 60 matching `beverage-preparations` · India) |
| Dairy Milk | 7622202818332 | ⚠️ nutrition only (58.9 g sugar, 18.7 g sat fat, 6.8 g protein, 524 kcal per 100 g, sodium 0); **no name or pack size**; malformed tag `en:Cadbury` | **Compare "Less sugar"**: Amul Sugar-free 0.5 g, Amul 99% cacao 1.2 g (24 of 34 evaluated / 90 matching `chocolates` · India). Quick View honestly shows "Product name not in this record". |
| Frooti | 8902579000738 | ❌ not on OFF | **"Not found → Photograph the label"** live (Gemini), per-100 ml values. Sample fallback: `Sample: clear label`. |

**Avoid on stage:** Boost → "Less sugar" (its only result is Glucon-D, which the community record lists as 0 g sugar even
though it's glucose). Use it only as the answer to "why do you label community data?".

**Changes (≈ 15 min):**
1. `lib/off/candidates.ts`: skip malformed category tags (keep only `^en:[a-z0-9-]+$`), so Dairy Milk searches
   `en:chocolates` first. Add a test for it.
2. `retail/store.ts`: item master leads with Dairy Milk, Boost and Frooti (Frooti shows "Product information
   unavailable"), plus 2–3 biscuits. Prices are simulated.
3. Offline fallbacks: capture the real OFF records + category searches for Boost and Dairy Milk into
   `src/lib/__fixtures__/` (the same `scripts/off-capture*.mjs` approach, contact redacted). Extend sample barcode
   mode, sample compare and sample retail to replay them.
4. `DEMO.md`: rewrite the script around Boost (barcode → portion → How calculated → Compare: More protein), Dairy Milk
   (Compare: Less sugar), Frooti (not found → photograph → confirm → Quick View), Family Lens, Retail bill with all
   three → WhatsApp. Warm-up commands use these barcodes.
5. Re-run the comparisons live after the fix. Tests, lint and build.

## PRIORITY 2 (only if time remains after Priority 1 is verified): re-theme through the existing design tokens (one place → every screen)
All colours flow from the `@theme` tokens in `src/app/globals.css` (`paper`, `paper-2`, `card`, `ink`, `ink-2`,
`ink-3`, `hair`, `turmeric*`, `leaf*`, `chilli*`, `slate`). Swapping those values restyles every screen at once,
including Retail, Compare, Family and Rahasya Connect, with no component rewrites.

| Token | Now (paper) | New (espresso) |
|---|---|---|
| paper (page bg) | #fbf7ee | #120d09 |
| paper-2 | #f3ecdc | #1c140e |
| card | #fffdf8 | #201711 (plus a glass treatment through a utility) |
| ink (text, borders, "filled" buttons) | #14120f | #f6eadb (warm cream) |
| ink-2 / ink-3 | #3f3a33 / #635c50 | #d9c7b2 / #a8937c (both ≥ 4.5:1 on bg) |
| hair | #d8cdb8 | #3a2b1f |
| turmeric / deep / wash | #e3a008 / #8a5d00 / #fbecc4 | #f5a524 / #ffcf73 / #3a2710 |
| leaf / wash | #2f6b3a / #e2eedf | #6fd08c / #14281a |
| chilli / wash | #b42318 / #fbe5e1 | #ff8a7a / #3a1712 |
| slate | #3b4652 | #9fb3c8 |

`bg-ink text-paper` elements (step rail, VS band, totals bar) automatically become cream-on-dark inversions, so they
stay legible.

## The "wow" layer (small, purposeful, all disabled under reduced motion)
1. **Ambient glow:** fixed radial turmeric/ember glows behind the page (CSS on `body`), like the Gcore edge glow.
   Performance-safe, with no canvas.
2. **Glass cards:** a `card` utility adds a 1 px warm border, an inner highlight and a soft amber outer glow on primary
   cards.
3. **Home:**
   - the `LabelDecodeHero` decode animation on phones too (after the three find options; it plays when scrolled into
     view);
   - a red scan `laser` on the Scan-barcode card, and a `sheen` on the primary CTA;
   - a staggered entrance.
4. **Quick View:** a big glowing "answer" number (key nutrient for the portion, count-up from 0 using the same engine
   output), with essential rows that stagger in.
5. **Compare:** remove the triple "Community data" heading, and stagger the options list.
6. **All screens:** `page-in` entrance (fade, rise, de-blur).
7. **Theme colour:** `viewport.themeColor` changes to espresso, so the phone browser chrome matches.

**Already in place:** the motion classes in `globals.css`, and the scroll-triggered hero (a one-line observer cleanup
is still to do).

## Risks and mitigations
- **Contrast:** check text tokens on bg against 4.5:1 with a quick script. Screenshot every screen.
- **Projector:** dark UIs can wash out on projectors. The phone mirror is fine; if the projector looks muddy, the old
  light palette can come back by restoring the token block, which I'll keep as a comment.
- **Rollback:** the change sits in one CSS block plus small className additions.

## Verification (≈ 10 min)
- `tsc`, `vitest` (244), `eslint`, `next build`.
- playwright-cli at Pixel size and 1366 px: home (hero animates, laser), live barcode → Quick View (answer counts up),
  Compare, Family, Retail summary and consent.
- Reduced-motion check.
- Screenshots `testdata/e2e/ui-*.png`, and a quick look at each one.
