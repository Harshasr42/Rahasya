# Retail Connect — scope (2026-12-06)

RAHASYA Retail Connect is a **simulated store counter**. It never claims a live POS connection.

## Works now
- Billing counter: scan/type barcodes (check digit by symbology; store-internal 20–29 codes accepted and found in the
  demo item master in sample mode), repeat scan raises the quantity, remove with Undo, name and price an unknown item by hand
  (labelled "named by hand" / "entered manually"), "Price unavailable" and a partial total otherwise (S5).
- Lookups: the same public barcode pipeline as the app (catalogue → Open Food Facts), 2 at a time, never blocking
  checkout; each lookup carries the bill ID and page-session ID and late answers for another bill are dropped (S2).
- Summary: per 100 g and per pack from the engine, missing values shown, inconsistent records flagged (SANITY_V1),
  "Where the sugar and sodium come from", AI insights (validated) or a labelled template.
- Customer hand-off: consent unticked, optional prices, Indian mobile validation, "Yes, this is my number",
  message preview, WhatsApp opened for the customer to send; PNG card via the share sheet or download; private
  link (needs migration 0004).
- The phone number lives only in the consent form's memory; cleared on share, cancel, new bill, page hide/unload;
  never stored, logged or sent to our server (S1). A refresh keeps the bill (this tab's sessionStorage) but not the
  number. Store dashboard counts this session, with a CSV of counts only.

## Needs a real POS integration
- Live connection to a store's billing system and item master; real prices, taxes, discounts and transactions.
- Store accounts and a server-side dashboard across devices.
- Prices: the demo item master prices are labelled simulated.

## Phase R: bill photo matching (2026-12-09)

Built and tested on mocks. No live Gemini calls were made. Real-bill checks are still open (see "Not yet verified").

### What changed

| Step | Code | Behaviour |
|---|---|---|
| Read the bill | `src/lib/billExtract.ts`, `src/retail/billExtraction.ts`, `/api/ai/bill-extract` | The printed `name` is kept exactly as printed. The reader's `suggested_name` is only shown as "Our reading: …". `pack_text` is kept only if `parsePack` accepts it. `is_food` is a hint. qty = units bought. A weighed line becomes qty 1 plus `soldWeight`, and the check is soldWeight × rate (per kg or per L unless `rate_unit` says otherwise). If the unit can't be worked out, the line stays unchecked. If the provider fails or the output is invalid, it is retried once on the next `GEMINI_MODEL`. The AI quota is spent once. |
| Identify | `src/retail/billIdentify.ts`, `/api/retail/identify` | Order: catalogue → OFF Search-a-licious with the printed name → with the suggested name. Output is suggested / choose / unidentified / not_food / pending_retry. Repeated lines are looked up once, at most 2 at a time. Retail has its own OFF cap of 3/min inside the provider-wide 8/min (`createFeatureAllow`), so Search keeps at least 5. Results are cached in `external_product_cache` under `text:<query>` for 6 h. |
| Confirm | `RetailScreen.tsx` | Nothing about a candidate is used until the user taps **Yes**. `identityConfirmedBy` (barcode / user) records who matched the line. It never changes where the values come from (OFF stays community data; catalogue stays catalogue). |
| Summary | `src/retail/billView.ts` | Item cards ("2 × 100 g pack (200 g bought)"). Whole-purchase amounts come from `calculate()`. The at-a-glance list ranks only matching nutrient/unit/basis groups, and only confirmed lines. "Check for my family" uses the existing on-device `WhoIsThisFor`. "Save these products" uses recents and stars. The WhatsApp text can be in English or Kannada. |

Unconfirmed lines are left out of: at a glance, the family check, saving, bill facts (AI summary, bill card, share links) and the WhatsApp nutrition lines. They are listed under "Check these on the packet".

### Data handling for the bill photo

- RAHASYA does **not store** the bill image. It is held in memory for one request, sent to the provider, and then discarded.
- The response to the signed-in user carries only the validated item fields: name, suggested name, pack text, qty, sold weight, prices, check and is_food.
- Server logs (`bill_extract`) record only route, status, model id, duration, line count, attempts and a redacted error code. They never record item names, prices, quantities or bill contents. This is tested in `tests/bill-extract.test.ts`. `/api/retail/identify` logs nothing of its own (retail code may not log, `tests/privacy-boundary.test.ts`).
- What the app says: "the photo is sent to Google's Gemini service to read it, and RAHASYA does not keep it". It makes no claim of immediate deletion or zero retention.

### Google-side processing (to be confirmed by the owner)

The code calls the **Gemini Developer API** (`generativelanguage.googleapis.com/v1beta`, key `GEMINI_API_KEY`), not Vertex AI. Google processes the image and may retain it under the Gemini API terms for the project's billing tier. The free and paid tiers have different data-use terms. The tier cannot be seen from the code.

**Owner action:** check the tier in the Google AI Studio project. Record the tier, the link to the terms you checked and the date you checked them here:

- Tier: _to be confirmed_
- Terms link: _to be confirmed_
- Checked on: _to be confirmed_

### Not yet verified

- Real bills. A live check needs paid Gemini calls (your approval) and 2–3 real bill photos. Until then, Phase R is verified only against mocked AI and identify responses.
- Matching quality on real Indian bill abbreviations against live OFF data. The unit tests cover the scoring rules, not real-world recall.
- The `text:` cache rows reuse `external_product_cache`. No migration is needed (the key is free text). Writes need `SUPABASE_SERVICE_ROLE_KEY`, as before.

## Retail Connect Phase 1: corrections (2026-12-27)

What the customer's page says about a bill now matches the bill. Tests: `src/retail/phase1Fixes.test.ts`.

- **Family check:** the link carries the whole ingredient list, the source's allergen and trace tags, and whether the record contradicts itself. A list that does not fit is left out whole, so the answer is "Check", never "nothing found". Items with no record are named as not checked.
- **No day limits in the basket check:** a whole pack is not a day's portion. Sugar and sodium stay under "Biggest sources". The product page still compares a portion with the member's limit.
- **Amounts:** screens, facts and the card all use `purchase()` (`src/retail/basket.ts`), so weighed items agree.
- **Long bills:** up to 200 lines per link. The card and link carry the 5 biggest sugar and sodium sources plus every item with no record (`cardFacts`).
- **Staples and treats** come from the record's category. Nothing is shown when no item has one.
- **Sources:** records shared by users are labelled as such, no longer as Open Food Facts. Scanned catalogue items keep their id, so swaps can appear.
- **Demo shop, items and prices** exist in sample mode only. A real bill says "your shop" until shop accounts exist (Phase 5).
- **Automatic WhatsApp sending was removed:** WhatsApp only delivers a pre-approved template to someone who has not written in the last 24 hours. "Customer can't scan?" opens WhatsApp on the shop's phone and says that the shop will see the number.

## Retail Connect Phase 2: a fast counter (2026-12-27)

Works on one phone, offline, with no account. Tests: `src/retail/phase2Counter.test.ts`, `tests/e2e/retail-counter.spec.ts`.
Where this section and "Works now" above differ, this section is current.

- **Counter first:** scan area, bill (newest first), total. The bill scrolls in its own space and the tab bar is hidden on `/retail`. Nutrition, AI insights, bill photo import and "Customer can't scan?" are behind "See summary".
- **Scanning:** the camera stays on. A code counts again only after 1.5 s out of view. A gun scan is caught in any box, and the box gets its text back.
- **Prices:** a new packet asks for price and name once. Tap a price for "This bill only" or "From now on".
- **Loose items:** per kg, litre or piece (piece added by the owner, 2026-12-27). "₹20 worth" charges exactly ₹20 and rounds the weight up to a whole gram.
- **Round-off:** nearest rupee, always shown. A bill of packets alone only rounds down, so it never goes above MRP.
- **Bills:** hold and resume. "Paid cash" / "Paid UPI" only notes how it was paid, and needs a price on every item. Editing a paid bill works on a copy; the day's total changes when it is paid again.
- **Today:** totals, CSV and reopen. Earlier days (30) are read-only.
- **Customer QR:** see Phase 3 below.
- **Storage:** database `rahasya-retail` version 2 (`items`, `open`, `bills`), up to 5,000 items. Paid bills keep items and prices, not nutrition. Sample mode uses its own database.

**Open**
- Not tested on a real barcode gun, phone camera or speaker.
- "Delete all my data" does not remove the shop's prices and bills yet (Phase 5). The Privacy page says so.
- **Kannada for native review:** all of `retail.c.*`, plus `retail.resumed`, `retail.empty`, `bshare.waiting`, `bshare.nothing` and the last line of `privacy.deviceRules`. Machine-drafted.

## Retail Connect Phase 3: the customer's basket page (2026-12-27)

Tests: `src/retail/phase3Basket.test.ts`, `tests/products-batch-route.test.ts`, `tests/e2e/retail-family.spec.ts`.
Where this section and earlier ones differ, this section is current.

- **QR:** the basket is inside it (`/basket#1.<count>.<items>`, `src/retail/basketCode.ts`), so it appears at once, offline, with no upload. Packets are barcodes only; loose items and store-made codes carry a short name. No price, shop or customer detail. A damaged or cut code is refused whole.
- **Long bills:** above 80 items or 760 characters, the 7-day private link is used, made on one tap. `/share/[token]` shows the same page. Its picture card is no longer on the page; the route stays.
- **Lookup:** `POST /api/products/batch`, up to 80 barcodes. A limit, outage or timeout is "busy", shown as "Looking up" and asked again for about 3 minutes, then "busy" with "Try again". Never "not found".
- **Family check:** on the phone only. "Nothing found" needs a confirmed record with an ingredient list we can read. Everything else is Avoid, Check or "Not checked". A doubtful match or a loose item's name can warn but never clear.
- **Ingredient lists in another script** (Hindi, Kannada) count as "not enough information" in every allergy and diet check, also on the product page.
- **Cancel a paid bill:** from Today, with a confirmation. It stays listed as cancelled, leaves the totals, and the CSV has a new `status` column. It can't be undone.

**Open**
- Not tested with a real phone camera scanning a real screen, or in a shop's light.
- New products share 12 lookups a minute across all users until Phase 4.
- An ingredient list in another language written in Latin letters (French, for example) can still hide an allergen word; the source's tags are the safeguard.
- "Other restrictions" typed on a member are not checked here, as on the product page.
- **Kannada for native review:** `bshare.p3.*`, `retail.c.cancel*`, `retail.r.msgLoose`, `retail.r.looseNote`. Machine-drafted.
