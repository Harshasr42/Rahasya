# RAHASYA — Round 2 demo script (3 minutes) + fallbacks + Q&A

## 5 minutes before you present
1. Open the demo URL on the phone, signed in to nothing (no account needed).
2. **Warm the cache** (from a laptop terminal; replace `<URL>`). Live lookups then answer from cache in about 1 s
   instead of 5–11 s, and stay well under Open Food Facts' 15 lookups/min limit.
   ```bash
   for c in 8901063139374 8901063093287 8901725016296 8901058005233 8901234567890; do curl -s -o /dev/null -w "$c %{http_code}\n" <URL>/api/products/barcode/$c; sleep 6; done
   for g in total_sugars protein; do curl -s -o /dev/null -w "compare $g %{http_code}\n" -X POST <URL>/api/products/compare -H "Content-Type: application/json" -d "{\"barcode\":\"8901063139374\",\"goal\":\"$g\"}"; sleep 8; done
   ```
3. Have a **Britannia Bourbon 60 g** packet in hand (barcode 8901063139374).
4. Open a second tab on `<URL>/?` so the home screen is ready. Clear Recently checked only if you want a clean start.

## The script
| Time | Say | Do |
|---|---|---|
| 0:00 | "Packaged-food labels are hard to read in a shop aisle, especially in English. RAHASYA turns one packet into a clear answer in seconds." | Home screen: point at **Scan barcode / Photograph / Search** and **Recently checked**. |
| 0:20 | "Fastest path: the barcode." | **Scan barcode** → camera or type `8901063139374` → **Find**. Quick View opens. |
| 0:40 | "Every number shows where it came from. This is community data from Open Food Facts, clearly labelled, never called verified." | Point at the source stamp and the retrieval date. |
| 0:55 | "Portions come only from the label: no guessing a biscuit's weight." | Tap **Half packet**: the numbers update. Tap **Total sugars** → **How was this calculated?**: printed value × portion ÷ 100, the formula ID and the source. |
| 1:20 | "Now the real question: is there a better choice?" | **Compare alternatives** → **Less sugar**. Read the coverage line: "Checked 20 of 35 records … listed for India." Show the top alternative **with its trade-offs** (more sodium, more fat). Tap **More protein** to show that the direction flips correctly. |
| 1:50 | "Different family members need different things, so there's no single health score." | Back → **Family Lens**: Appa agrees by typing his name, then set different portions per person. "Nothing is recorded as eaten." |
| 2:15 | "The jury asked: will people really scan every packet? They don't have to. The cashier already scans everything." | Home → **For stores: Retail Connect**. Tap 4 demo items plus one unknown barcode. Lookups run in the background; one shows **Nutrition missing**, one **Product information unavailable**, and the total says *partial* because that price is unknown. **Finish billing** → summary. |
| 2:40 | "The customer decides." | **Hand to customer** → tick consent, enter the number, confirm it → **Open WhatsApp**: the message opens, pre-filled, for the customer to send. "RAHASYA never sends automatically." |
| 2:55 | "And if something on the label is wrong, Rahasya Connect prepares a complaint for FSSAI's official portal. The user always submits it themselves." | Mention only. |

## If something fails, switch to sample mode (rehearse this)
Every step has an offline twin on the home screen under **Try with sample data**. Each is badged *Sample — not live*.
| Fails | Switch to |
|---|---|
| Wi-Fi / Open Food Facts down during the barcode lookup | **Sample: barcode lookup**, then type `8901063139374`. This replays the real recorded record. |
| Compare is slow or down | From the sample barcode product, **Compare alternatives**. This replays the two real recorded searches; same pipeline, same answer. |
| Photo/AI (Gemini) fails | **Sample: clear label** → Take photo → **Confirm the clear values** → Continue. |
| Retail lookups fail | **Sample: Retail Connect bill (offline)**. |
Say it out loud: "This is our recorded offline mode. Same code, recorded data." Never present a sample as live.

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
