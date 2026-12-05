# RAHASYA — Round 2 demo script (3 minutes) + fallbacks + Q&A

## Your demo packs (verified live against Open Food Facts, 2026-12-05 ~9 pm)
| Pack | Barcode | What happens | Use it for |
|---|---|---|---|
| **Boost** | 8909106018327 | Full record, 9 g sachet, per 100 g values | Barcode → Quick View → **Compare: More protein** (Horlicks Lite 13.0 g / Classic 11.0 g vs 7.5 g) |
| **Dairy Milk** | 7622202818332 | Nutrition present, **no name or pack size in the community record** (shown honestly) | **Compare: Less sugar** (58.9 g → Amul sugar-free 0.5 g; 24 of 34 India chocolate records qualified) |
| **Frooti** | 8902579000738 | **Not on Open Food Facts** | "Not found → **Photograph nutrition label**" → confirm → Quick View (per 100 ml) |
⚠️ Don't tap **Boost → Less sugar** on stage. Its only match is Glucon-D, listed with 0 g sugar in community data. Keep
it for the question "why label community data?"

## 5 minutes before you present
1. Open the demo URL on the phone. No account is needed.
2. **Warm the cache** from a laptop (replace `<URL>`), so lookups answer in about 1 s:
   ```bash
   for c in 8909106018327 7622202818332 8902579000738 8901063139374; do curl -s -o /dev/null -w "$c %{http_code}
" <URL>/api/products/barcode/$c; sleep 6; done
   curl -s -o /dev/null -w "boost protein %{http_code}
" -X POST <URL>/api/products/compare -H "Content-Type: application/json" -d '{"barcode":"8909106018327","goal":"protein"}'; sleep 8
   curl -s -o /dev/null -w "dairymilk sugar %{http_code}
" -X POST <URL>/api/products/compare -H "Content-Type: application/json" -d '{"barcode":"7622202818332","goal":"total_sugars"}'
   ```
3. Hand-check on the physical packs: **Boost** (35 g sugar, 7.5 g protein per 100 g) and **Dairy Milk** (58.9 g sugar,
   18.7 g sat fat per 100 g). If a printed value differs, say "community data can be out of date, which is why we show
   the source", or photograph that label instead.

## Scoring map (Round 2: 5 × 10 marks)
| Criterion | Show |
|---|---|
| Working progress | The live script below on Boost / Dairy Milk / Frooti, plus the offline switch |
| Technical build | `/journey` → "Under the hood": AI reads, you confirm, code calculates; 251 tests; OFF v3.6 + cache + rate limit; offline replay |
| Design & ease of use | Home hero (scan → answer → better choice), 2 taps to an answer, 1 tap to reopen |
| Acting on Round 1 feedback | `/journey` → "You asked. We built it." → **Try a bill** (Retail Connect) |
| Teamwork & plan to finish | `/journey` → Team roles + Done / Next 2 weeks / Later |

**Opening (15 s):** let the Home hero play once: "Scan once. Know instantly. Choose better." The animation shows the
real Boost record (3.2 g sugar in a 9 g sachet → a better choice at 13.0 g protein → how it was calculated).
**Closing (20 s):** Home → **Since Round 1** page: feedback → what we built → team → plan to finish.

## The script (3 minutes)
| Time | Say | Do |
|---|---|---|
| 0:00 | "In a shop aisle nobody reads a nutrition table, least of all in English. RAHASYA turns one packet into a clear answer." | Home: **Scan barcode / Photograph / Search**, **Recently checked**. |
| 0:15 | "Fastest path: the barcode." | **Scan barcode** → camera on **Boost** (or type 8909106018327) → Quick View. |
| 0:30 | "Every number says where it came from. This is community data, labelled, never called verified." | Point at the source stamp and date. Tap **Whole packet** (9 g sachet): the values update. Tap **Total sugars → How was this calculated?**: printed value × portion ÷ 100, the formula and the source. |
| 0:55 | "Is there a better choice?" | **Compare alternatives → More protein**: Horlicks 13.0 g vs 7.5 g, with trade-offs, plus the coverage line "Checked 14 of 60 records … listed for India". |
| 1:15 | "Different goal, different product." | Back → **Scan barcode** → **Dairy Milk** (7622202818332). "The community record has no product name, so we don't invent one." **Compare → Less sugar**: 58.9 g → 0.5 g. |
| 1:40 | "Not every product is in any database." | **Scan barcode** → **Frooti** (8902579000738) → *not found* → **Photograph nutrition label** → photo → **Confirm the clear values** → Continue → Quick View per 100 ml. |
| 2:05 | "Different family members need different things, so no single health score." | **Family Lens**: Appa types his own name to agree; different portions per person. "Nothing is recorded as eaten." |
| 2:20 | "Jury asked: will people scan every packet? They don't have to. The cashier already does." | Home → **Retail Connect**: tap **Dairy Milk, Boost, Frooti** + a biscuit. Frooti → *Product information unavailable* and a partial total. **Finish billing** → summary → **Hand to customer** → consent + number → **Open WhatsApp**. "Customer sends it; we never auto-send." |
| 2:55 | "And if a label looks wrong, Rahasya Connect prepares a complaint for FSSAI's official portal." | Mention only. |

## If something fails, switch to sample mode (rehearse this)
On home, under **Try with sample data** (everything is badged *Sample — not live*):
| Fails | Switch to |
|---|---|
| Barcode lookup / Wi-Fi | **Sample: barcode lookup**, then type 8909106018327 (Boost) or 7622202818332 (Dairy Milk): the real records, recorded |
| Compare | From a sample product → **Compare**: replays the real recorded searches, same answer |
| Frooti photo / Gemini | **Sample: clear label** → Take photo → Confirm the clear values → Continue |
| Retail lookups | **Sample: Retail Connect bill (offline)** |
Say it out loud: "recorded offline mode, same code". Never present a sample as live.

## Q&A answers (short)
- **Why trust the numbers?** The AI only copies printed values. The user confirms them, and tested code does all the maths
  (decimal arithmetic, formula shown on screen). Every number carries its source and evidence status. A missing value
  is shown as missing, never zero.
- **Why no health score?** One packet means different amounts for a child, a parent and a grandparent. We show absolute
  amounts per person and each person's own target, never a single label like "healthy".
- **Where does the data come from?** Three places:
  1. The packet itself (photo, confirmed by the user).
  2. Open Food Facts community data, labelled as such and never called verified.
  3. Our own double-transcribed catalogue.
  Comparisons only use the same category, the same reference basis (per 100 g vs per 100 g) and the same units.
- **Is the comparison complete?** No, and we say so on screen. "Checked 20 of 35 records matching chocolate biscuits ·
  listed for India." Being listed for India on Open Food Facts doesn't mean a shop stocks the product.
- **How will this scale?** Through retail billing: the cashier's scan becomes the customer's summary. Today it's a
  simulated store; next comes a POS integration pilot. For shareable links we've designed 32-byte random tokens,
  stored only as SHA-256 hashes, expiring and revocable.
- **Privacy?**
  - No account is needed and no photos are kept.
  - Recently checked stays on the device.
  - Family profiles never go to AI.
  - The WhatsApp number isn't stored.
- **Kannada?** The language system is built and Kannada strings are in native-speaker review. We don't ship unreviewed
  translations of health information.
- **Roadmap:** native-speaker Kannada and audio, manufacturer corroboration, FSSAI rules registry, a WhatsApp bot,
  weekly family reports.
