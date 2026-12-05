# RAHASYA: Team guide (every feature: how to use it, why it exists, what data it needs, what to tell judges)

---

## PART A: The big idea (say this if asked "what is RAHASYA?")
"In a shop aisle nobody reads a nutrition table. RAHASYA turns any packet into a clear answer in seconds. **Scan once,
know instantly, choose better.** AI only *copies* the printed label, you *confirm* it, and tested code does *all*
the maths, so every number can be traced back to its source."

**Three data sources, always labelled on screen:**

| Source | Where it comes from | Label you see | Trust level |
|---|---|---|---|
| Your packet photo | AI copies the printed table; **you confirm** | "From your photo — confirmed by you" | Highest for *your* packet |
| Open Food Facts | Free public database, filled by the community (API v3.6) | "Community data — not checked against your packet" | Useful but can be wrong |
| RAHASYA catalogue | Our team types each pack twice, independently, and compares | "Double-transcribed from package" | High (empty today; filling it is in the plan) |

**Golden rules (they're in the code, not just the slides):**
- A missing value is shown as **missing, never as 0**.
- AI never calculates.
- There's no "healthy/unhealthy" score.
- Nothing is sent or submitted without the user's action.

---

## PART B: Every feature, step by step

### 1. Home screen (`/`)
- **What you see:**
  - the headline and the animated phone (the *recorded* real Boost example: scan → 3.2 g sugar → a better choice →
    how it was calculated);
  - three ways to find a product;
  - **Recently checked**, **Since Round 1**, **For stores: Retail Connect**, and **Try with sample data**.
- **Why:** one clear question, "What product are you checking?". No sign-up and no tutorial.
- **Judge line:** "Two taps to an answer for a new product, one tap for a product you've checked before."

### 2. Scan barcode (`/barcode`)
- **How:**
  1. Tap **Scan barcode**, then **Start camera**, and point it at the barcode. It reads automatically on Android
     Chrome.
  2. If the camera can't read it (iPhone Safari, or an old phone), type the digits under the bars in **"Or type the
     barcode number"** and tap **Find**.
- **Data to give:** the 8–13 digits under the barcode. The app checks the last digit (the "check digit"), so a typo
  is caught before any lookup.
- **What happens:**
  1. RAHASYA's own catalogue is checked first.
  2. Then Open Food Facts.
  3. Then the result:

  | Result | What the app does |
  |---|---|
  | Found | Opens Quick View |
  | Found but no nutrition | Shows the product and "Photograph the label to fill these" |
  | Not found | Offers **Photograph nutrition label** or **Search** |
  | Too many lookups / database down / offline | A clear message and a **Retry**. The number you typed is kept |
- **Your demo packs:**
  - **Boost** `8909106018327` (complete record)
  - **Dairy Milk** `7622202818332` (values present, no name in the record)
  - **Frooti** `8902579000738` (not in the database)
- **Why it exists:** typing nutrition values is slow and error-prone; a barcode is the fastest way to identify a
  product.
- **Judge Q, "What if the database is wrong?"** "That's why every number shows *community data*. The user can
  photograph the actual label, and the packet always wins."

### 3. Photograph nutrition label (`/scan`)
- **How:**
  1. Tap **Photograph nutrition label**, then **Take a photo of the nutrition table**.
  2. Wait for "Reading the label…".
  3. The review screen lists each value with a state: **Awaiting confirmation**, **Needs review** or **Not readable**.
  4. Tap **Confirm the clear values**. Fix any value with **Edit** if it differs from the packet.
  5. Tap **Continue** to open Quick View.
- **Data to give:** a sharp photo of the **nutrition table only**, flat, in good light, without glare, filling the
  frame.
  - The app checks for blur, darkness, glare and size first and asks you to retake if needed.
  - After **2 failed tries** it offers **Enter values manually**.
- **Field-level confirmation:**
  - You can confirm the clear values even when some need review.
  - Unconfirmed or unreadable values are **never used in any calculation**.
  - When you edit a value, the original is kept, so it stays traceable.
- **Per-serving vs per-100 g conflict:** if the two columns disagree, the app asks you which column to use.
- **Privacy:** the photo goes to the AI provider only to read it. **RAHASYA doesn't store photos.**
- **Live needs:** internet, the Gemini key, and Cloudflare Turnstile (an invisible bot check that signs the device in
  anonymously).
- **Judge Q, "Why should we trust AI?"** "The AI only copies; it never calculates. You confirm, and code calculates
  with exact decimal maths. If the AI misreads, you see the value and correct it."

### 4. Search product (`/search`)
- **How:** type at least 2 letters of a product or brand. If a product has several variants (pack sizes), you pick
  the exact one.
- **Data:** searches **RAHASYA's checked catalogue only**. It's empty today (the next step is the team's
  double-transcribed packs), so it shows "Not in catalogue yet", with Scan barcode and Photograph as fallbacks.
- **Why not search Open Food Facts?** Their official docs don't offer a reliable text search and say "don't use
  search-as-you-type". We followed the rules rather than abusing their API.

### 5. Quick View: the answer screen (`/product`)
- **Product card:** name, pack size, a **source stamp**, and "Retrieved / Checked {date}". For community data it adds
  an Open Food Facts licence note and a **View record** link.
- **Missing values:** a warning lists anything missing ("never counted as zero") with a button to photograph the label.
- **Portion chips:**
  - **1 serving**, **Whole packet**, **Half packet (estimate)**, **1 piece** and **Custom amount** (− / + or type
    grams).
  - They appear **only if the label gives that information**. We never guess a biscuit's weight.
- **The glowing answer card:** the key value for your portion (for example **3.2 g total sugars in a 9 g sachet**).
- **Essential rows:** Energy, Total sugars, Sodium, Saturated fat, Protein. **Tap any row** to open **"How was this
  calculated?"**:
  1. printed value
  2. portion
  3. formula (for example **35 × 4.5 ÷ 100**)
  4. unrounded → displayed result
  5. source and evidence
- **Actions:** **Compare alternatives**, **Family Lens**, and **Save on this device** (a star). Saved items appear
  first in Recently checked.
- **All nutrition values and calculations:** every nutrient. For community data there's also **"These values match my
  packet"** (you checked them by hand; the source is still kept).
- **Why should I trust these numbers?** Product, the evidence for each value, how it's calculated, which FSSAI checks
  are *not* done by the app (licence or recall: links to the official FoSCoS site), and unresolved issues.
- **Judge line:** "Every number on this screen can be traced: tap it and you see the exact formula and source."

### 6. Compare alternatives (`/choose`)
- **How:**
  1. Pick **one goal**: **Less sugar / Less sodium / Less saturated fat / More protein**. Only goals the data supports
     are shown.
  2. Read the **coverage line**, for example "Checked 34 of 90 Open Food Facts records matching: chocolates · listed
     for India. 24 qualified. Not every product on the market is included."
  3. The **versus card** shows this packet vs the alternative with bars, then **trade-offs** (where the alternative
     is worse), evidence, date and allergens.
  4. **Other options** lets you tap to switch the featured alternative.
- **How it works:**
  - Same exact category and India-tagged records.
  - Compares **per 100 g with per 100 g only** (or 100 ml with 100 ml); never mixes solids and drinks or g and mg.
  - "More protein" ranks higher-first; the others rank lower-first.
  - The same product in another pack is excluded.
  - At most 2 requests, ranked by our own code.
- **Demo:**
  - Boost → **More protein**: Horlicks Lite 13.0 g vs 7.5 g.
  - Dairy Milk → **Less sugar**: Amul sugar-free 0.5 g vs 58.9 g.
  - **Avoid Boost → Less sugar** (Glucon-D is listed with 0 g sugar in community data). Use it only as the example of
    why we label sources.
- **Judge Q, "Why no health score?"** "A single score hides trade-offs and means different things for a child and a
  grandparent. We show one clear goal, the trade-offs, and let people decide."

### 7. Family Lens (`/family`)
- **How:**
  1. Open it from Quick View.
  2. Tap **Family** to see the people (sample: Appa, Amma, Ravi).
  3. Each adult **agrees by typing their own name**. This is self-consent on a shared phone; nobody can agree for
     someone else.
  4. Set a portion per person with − / +. Each person sees their own absolute amounts and can expand "How was this
     calculated?".
  5. Optionally add a personal daily target: the % shown is against **their own** target, never a medical claim.
- **Banner:** "Compare possible portions… **Nothing is recorded as eaten.**"
- **Privacy:**
  - For scanned barcode products it's calculated **on the phone only**: no database, nothing sent to AI.
  - Family names never go to AI.
- **Why:** one packet means a different amount on every plate.

### 8. Rahasya Connect: FSSAI concern helper (on scan and family screens: "Report a concern")
- **How:**
  1. First it asks: is this a **preference** (then it suggests Compare instead) or a **concern** (wrong label,
     missing information, etc.)?
  2. Pick a category.
  3. It shows an **evidence checklist** (photo of the label, batch number, purchase bill…) and builds a **factual
     summary** from confirmed values only.
  4. **Copy** it, then **Open the official FSSAI portal**.
- **Rules:** **the user submits it themselves.** The app never claims "submitted" or "resolved". A high sugar number
  alone is **not** a violation.
- **Why:** it turns a frustrated customer into a well-formed official complaint, without the app pretending to be
  the regulator.

### 9. Retail Connect: the answer to Round 1 feedback (`/retail`)
- **Labelled "Simulated store — not a real POS; prices simulated".**
- **How:**
  1. **Billing counter:** type or scan barcodes, or tap the demo item buttons (Dairy Milk, Boost, Frooti, biscuits).
     Each line instantly shows **Looking up…**, then **Nutrition available · community data**, **Nutrition missing**
     or **Product information unavailable**.
  2. Change quantity with − / +. For unknown items, enter a price (shown as **entered manually**) or leave **Price
     unavailable**. The total is then marked **partial**; prices are never invented.
  3. **Finish billing** opens the **grocery nutrition summary**: per-product values per 100 g and per pack, missing
     data flagged, and no basket-wide score.
  4. **Hand to customer to share** → the customer reads it, ticks **I agree**, optionally **Include prices**, types
     their WhatsApp number, and confirms "**Send to +91 98xxxxxx10? Yes, this is my number**".
  5. **Open WhatsApp** opens WhatsApp pre-filled. **The customer presses send**; RAHASYA never sends automatically.
- **Top tiles:** a session-only partner dashboard (bills, products, identified, need checking, summaries, shared by
  customer). No customer data is stored, and the number isn't stored.
- **Why:** "People won't scan every packet, and they don't have to. The cashier already scans everything."
- **Judge Q, "Is it connected to a real store?"** "No, it's a simulation using the same lookup engine. Next comes a
  POS pilot. For shareable links we've designed 32-byte random tokens stored only as hashes, expiring and revocable."

### 10. Recently checked and Save
- Every product you open is remembered **on this device only** (just a reference, never photos or values).
- Tap it to reopen in one tap; no new photo. The star marks saved items, and **×** removes an item.
- **Why:** repeat purchases are most of shopping, so they shouldn't cost a second scan.

### 11. Since Round 1 page (`/journey`)
- Three sections:
  - *You asked. We built it.* The jury question, then three answers with **Try it** buttons.
  - *Under the hood.* 251 tests, 0 numbers calculated by AI, 100% values traceable, OFF v3.6, comparison limits,
    offline mode, plus a flow diagram.
  - *Team roles and plan to finish.* Done / Next 2 weeks / Later.
- **Use it to open or close your pitch.** It maps to 3 of the 5 scoring criteria.

### 12. Sample / offline mode (Home → Try with sample data)
- Every item is badged **"Sample — not live"**:
  - Sample barcode lookup (type Boost or Dairy Milk): the **real** records, recorded.
  - Sample clear / partly readable / unreadable label.
  - Sample search.
  - Sample Retail bill.
- These work **with no internet** through the same code. **Always say "recorded offline mode" out loud.**

---

## PART C: Deploy and push (what YOU must do; I can't log in for you)
1. **Deploy to Vercel** (about 10 min). Open **PowerShell** (not this chat) and run:
   ```
   cd C:\dev\label-padho\app
   npx vercel@latest
   ```
   Log in through the browser, then answer: Set up and deploy **Y** → your scope → link existing **N** → name
   `rahasya` → directory `./` → modify settings **N**.
2. **Add your keys:**
   - vercel.com → project `rahasya` → Settings → Environment Variables.
   - Copy every line of `C:\dev\label-padho\app\.env.local` (NAME = VALUE).
   - Tick all environments.
   - Then run: `npx vercel@latest --prod`
3. **Turnstile** (only needed for the photo flow): Cloudflare dashboard → Turnstile → your widget → add the hostname
   `rahasya-xxxx.vercel.app`.
4. **Push to GitHub** (only if the rules need a repo link): create an **empty private** repo on github.com, then tell me
   its URL. I'll add it as the remote and push the commit. **Never commit `.env.local`**; it's already ignored.
5. **If anything fails:** present from this laptop at **http://localhost:3100**. It's running and fully tested.

## PART D: Before you go on stage
- Open Home and let the hero play.
- Warm up Boost → Compare (More protein) and Dairy Milk → Compare (Less sugar).
- Charged device, brightness at maximum, Do Not Disturb on, packets in hand.
- Rehearse once live and once in sample mode.

## Verification after approval
- `app/GUIDE.md` written.
- Local commit created (`git status` clean except ignored files).
- Typecheck and tests still green.
