# Retail Connect: from demo counter to a shop's daily tool

## Context

Retail Connect today is a one-phone demo of a store counter. You asked for a production-level version that is practical and easy for both the shopkeeper and the customer.

**Your decisions (2026-12-27)**
- Serve both kinds of shop: small shops with no computer, and shops with a billing machine.
- Billing depth: a quick bill, not GST invoicing, stock or credit.
- Shopkeeper sign-in: email code.
- First real use: a pilot in one real shop.

**What success looks like**
- The shopkeeper bills faster than with paper or a calculator, and does nothing extra for nutrition.
- The customer gets a useful answer for their own family within seconds, with no app, sign-in or phone number.

## The design in one picture

| | Small shop, no computer | Shop with a billing machine |
|---|---|---|
| Shopkeeper does | Scans items on a phone, taps "Paid cash" or "Paid UPI" | Puts up one poster, once |
| Customer does | Scans the QR on the shop's phone | Scans the poster, photographs the printed bill |
| Customer sees | The same basket page | The same basket page |

**Main idea: the basket travels inside the QR itself** (`/basket#…`: barcodes, quantities and short names for loose items).
- The part after `#` is never sent to our server when the page opens. The page then asks us only about the product barcodes and, from Phase 5, adds one to the shop's daily count.
- The shop needs no internet, sign-in or waiting to show the QR, and we store no customer bill.
- Nutrition values always come from our own lookup. Today the shop's phone supplies them, so a fake page could be made.
- I measured the size with the project's QR library. At its lowest error-correction level, 20 packets + 5 loose items gives 73×73 squares and 40 + 8 gives 97×97. Bills larger than that use the existing 7-day private link. Real-phone scanning is still to be tested.
- Trade-off: a QR link can't be switched off later. It holds only a product list and the shop's code, never a name or number.

## What is wrong today

I ran the current code to confirm rows 1–4 and 8. The rest are from reading it.

| # | Problem | Where |
|---|---|---|
| 1 | **Safety: an allergen can vanish.** Ingredients are cut at 400 characters and the record's allergen tags are dropped. A groundnut product changed from "Avoid" to no allergy warning on the customer's page | `src/retail/basketInsights.ts:27`, `src/retail/liveLookup.ts`, `src/family/basketFit.ts:22` |
| 2 | Weighed items show the wrong amount: the screen says 25 g sugar, the customer's card says 50 g | `src/retail/billFacts.ts:31-69` |
| 3 | The QR fails if any product name is over 60 characters, or at about 66 items. Items after the 40th silently miss the family check | `src/retail/billCard.tsx:13,35` |
| 4 | "Check" appears too often to be useful. For an adult, it shows whenever sodium is missing from the record, or a whole pack holds more than one day's limit | `src/family/basketFit.ts`, `src/family/productFit.ts` |
| 5 | A saved price can never be corrected. Demo prices override the shop's own | `src/app/retail/RetailScreen.tsx:94,462` |
| 6 | Real users see demo items and the name "RAHASYA Demo Mart" | `src/retail/store.ts`, `RetailScreen.tsx:394` |
| 7 | No way back to the bill after Finish. "New bill" clears with no undo. Only one bill at a time, and closing the tab loses it | `RetailScreen.tsx:283` |
| 8 | "Toilet cleaner" and "foil" count as food staples (the rule matches "oil") | `basketInsights.ts:33-34` |
| 9 | Automatic WhatsApp sending can't reach a new customer: WhatsApp requires a pre-approved template | `src/app/api/retail/whatsapp-send/route.ts:19` |
| 10 | The number form opens WhatsApp on the **shop's** phone, so the shop sees the customer's number. The wording doesn't say so | `RetailScreen.tsx:779` |
| 11 | The camera closes after every item. A barcode gun types into the price box if the cursor is there | `src/components/BarcodeScanSheet.tsx:36`, `RetailScreen.tsx:217` |
| 12 | Bill photos upload at full size (host limit 4.5 MB by default), and a signed-out user is told to go and photograph a label first | `src/components/BillPhotoImport.tsx:41` |
| 13 | Product lookups share 12 a minute across **all** users, and bill-name searches 3 a minute. One long bill takes many minutes | `src/lib/off/client.ts:39,101` |
| 14 | Community records are labelled "Open Food Facts". Scanned items never get swaps because the catalogue id is dropped | `liveLookup.ts:21` |
| 15 | After 500 saved items, some prices are lost on reload. The counter doesn't open offline | `src/retail/itemCache.ts:8,59`, `public/sw.js:5` |

## Phases

Each phase ends with a short report and the diff, and then I stop for your approval. No commit, migration, deploy or paid call happens without your OK.

### Phase 1: Make today's feature correct
No new screens and no database change.
- Carry full ingredients, allergen tags, trace tags and the label-consistency result into the family check (rows 1, 14). Reuse `allergenAlerts`, `memberFit` and `checkSanity`.
- Basket check uses label facts only: allergens, diet, child warnings, contradictory label, no ingredient list. Sugar and sodium stay in "Biggest sources", not in "Check" (row 4). Add an option to `memberFit`; the product page keeps its behaviour.
- Use `purchase()` from `src/retail/billView.ts` for every amount, so all screens and the card agree (row 2).
- Shorten long names for display and raise the limits so no item is dropped silently (row 3).
- Replace the staple/treat word guess with the record's categories. If there is no category, show nothing (row 8).
- Show the demo shop and items only in sample mode; the production guard stays (row 6).
- Remove automatic WhatsApp sending (row 9). Keep the number form as "Customer can't scan?", stating that the shop will see the number (row 10).
- **Tests:** one failing-first test per row, including "allergen after character 400" and "allergen known only from tags".

### Phase 2: A fast counter for the shopkeeper
Works on one phone, offline, with no account.
- **Split `RetailScreen.tsx` (847 lines)** into a shared `useBill` hook, the counter and the summary, so the customer page can reuse the same logic.
- **Scanning:** the camera stays open between items, with a beep, vibration and a pause against double reads (a `continuous` option in `useBarcodeCamera`). Gun scans are caught even when a price box is active.
- **Prices that learn:** the first sale of an item asks for name and price once. After that it is automatic. Tap any price to correct it, "this bill only" or "from now on".
- **Loose items:** a grid of the shop's own items (rice, dal, sugar) with a price per kg or litre. Enter 250 g / 500 g / 1 kg, or an amount such as "₹20 worth".
- **Several open bills:** "Hold" keeps a bill and starts the next one. Bills survive closing the app.
- **Finish in one tap:** "Paid cash" or "Paid UPI" closes the bill. This only records how it was paid; no money moves through RAHASYA.
- **Done screen:** total, large customer QR, "New bill" and "Edit bill". Scanning the next item starts a new bill. The QR can also be shown before payment.
- **Today:** number of bills, cash total, UPI total, reopen a bill, CSV. Closed bills stay on this phone for 30 days.
- **Honest labels:** "Not a GST tax invoice", an optional 14-digit FSSAI number, a visible round-off line, and a reminder not to charge above MRP.
- **Existing extras** (nutrition summary, AI insights, bill photo import) stay, behind "See summary", so they never slow billing.
- **Storage:** upgrade the existing `rahasya-retail` device database, keep saved prices, and raise the limit to 5,000 items. Add `/retail` to the offline shell and hide the bottom tab bar there.
- **Tests:** loose-item arithmetic, rounding, held bills, storage upgrade, gun-in-price-box, offline bill, and day total equal to the sum of its bills.

### Phase 3: The customer's basket page
- **New route `/basket`** and `src/retail/basketCode.ts` (read and write the QR content, strictly validated and size-limited). `/share/[token]` shows the same page for large bills and old links.
- **New route `POST /api/products/batch`:** up to 80 barcodes in one request, using the existing `discover()`. Items still being fetched say "Looking up", never "not found".
- **What the customer sees, in order**
  1. **For your family:** Avoid / Check / Nothing found, per member.
  2. No profile yet? One tap on what they avoid (peanut, milk, gluten, Jain, for a child…). It stays on their phone and can be saved as a family member. Most first-time visitors will need this.
  3. The biggest sugar and sodium sources in this basket.
  4. Every item with its source, and "Photograph the label" where nothing is known.
  5. Save the basket, or share on WhatsApp from **their own** phone (free, no number typed).
- **Tests:** broken or oversized codes, script text in names, no family data in any request, 0 serious accessibility issues, and 360 / 412 / 1366 px screenshots.

### Phase 4: Product data and the bill photo route
- **Local copy of Open Food Facts India** (27,095 products listed on its India page). Its own guidance is to use the bulk export rather than the live service for this. `scripts/off-import-india.mjs` fills the existing `external_product_cache`; refresh it monthly.
  - **First check:** import 100 rows and confirm the export has the format our reader accepts. If it doesn't, I stop and tell you before continuing.
- **Migration 0010:** only what bill-name matching still needs. The name search itself (`find_cached_products()`) comes with 0009, the product resolver, which needs 0007.
- **Customer bill photo** on `/basket`, usable in any shop, also linked from Home:
  - up to 3 photos for long bills, made smaller on the phone first (`prepareImage`);
  - the one-time person check appears right there (`SignInGate`);
  - no prices to review, just one "Are these right?" list with "Not this" on each line;
  - an item matched only by its bill name can say Avoid or Check, but **never** "Nothing found" for an allergy.
- **Cost protection:** a daily limit on bill readings across all users, using the existing limiter.
- **Tests:** PGlite dry run with rollback for 0010, matching on real bill abbreviations, overlapping photos, and limit reached.

### Phase 5: Shop account, backup and poster
- **Email code sign-in** upgrades the current anonymous account, so nothing on the phone is lost. Billing never requires it.
- **Migration 0011:** `shops`, `shop_items` and daily counts, each readable only by its owner. Anonymous accounts can't create a shop.
- **Price list backup:** works offline and syncs later. A second phone with the same email shares the list, and the latest price wins. Bills and sales totals are **not** uploaded.
- **Poster:** an A5 picture with the shop's name, QR and three steps, shared to a print shop by WhatsApp or saved.
- **Shop counts:** how many times customers opened a basket or poster page, per day. No customer details.
- Extend "Export" and "Delete all my data" to cover the shop.
- **Tests:** two-shop isolation, new-phone restore, two phones editing one price, an email already in use, and delete.

### Phase 6: Pilot in one shop, two weeks
**Before it starts**
- Take the shop's 100 best-selling packets and check how many have nutrition. Fill the gaps from the real labels with the existing double-entry sheets.
- Test on the shop's real phone, barcode gun and lighting, and scan the QR with 3 different customer phones.
- Have the shopkeeper use it alongside their current method for the first two days.

**Targets to agree with you (starting proposals, not measurements)**

| Measure | Target |
|---|---|
| Wrong totals | 0 |
| Allergen on the label but not flagged, on a 50-packet check | 0 |
| 10-item bill, first scan to paid, second week | 45 seconds or less |
| Packets with nutrition available | 60% or more |
| Shown QRs that customers open | 20% or more |
| Shopkeeper still using it on day 14 | Yes |

If billing is slower than their current method, or a safety target fails, we fix that before adding anything.

## Left out on purpose
Decide these after the pilot: credit book, GST invoices and stock, a payment QR with the exact amount, receipt printers, scale-printed barcodes, "healthier swap sold in this shop", connection to billing machines, staff logins, and opening the QR inside the Android app (needs your signing key).

## Needed from you

| When | What |
|---|---|
| Phase 4 | OK for the large Open Food Facts download, migration 0010, and a few paid bill readings with 5–10 real bills |
| Phase 5 | An email sending service (Supabase's built-in one allows 2 emails an hour and only to team members) and OK for migration 0011 |
| Phase 6 | The pilot shop, a spending cap on the AI account, and a deploy OK |
| Before the pilot | An accountant's check of the "not a GST invoice" wording. Also whether to un-park Kannada: these screens will have only unreviewed Kannada text |

## How each phase is verified
- During work: only the tests for the change, plus `npm run typecheck`.
- End of phase: `npm run typecheck`, `npm test`, `npm run lint`, `npm run build` once. Then `npm run build:e2e` and `npx playwright test --grep "@retail|@family|@journey" --project m412`. The production guard runs separately on a normal build: `PROD_GUARD=1 npx playwright test --grep @prodguard`.
- Full walk-through from Phase 3: bill 3 packets and 1 loose item offline, pay, scan the QR with a second phone, tap "peanut", see the right item flagged, share on WhatsApp, and confirm no family data left the phone.
- Migrations: dry run and rollback in a local test database, then your approval, then a read-only check on the live one.
- Undo: each phase can be rolled back on the host, and every migration has a rollback file.
- `docs/retail-scope.md` and `tests/SCENARIOS.md` are updated each phase.

## Sources
- WhatsApp: [message rules](https://developers.facebook.com/documentation/business-messaging/whatsapp/messages/send-messages), [pricing from October 2026](https://developers.facebook.com/documentation/business-messaging/whatsapp/pricing)
- Open Food Facts: [bulk data](https://world.openfoodfacts.org/data), [API limits](https://openfoodfacts.github.io/openfoodfacts-server/api/), [India](https://in.openfoodfacts.org/)
- Supabase: [upgrading an anonymous account](https://supabase.com/docs/guides/auth/auth-anonymous/convert), [email limits](https://supabase.com/docs/guides/auth/auth-smtp)
- Vercel: [upload limit](https://vercel.com/docs/functions/limitations)
- FSSAI: [licence number on bills](https://mail.fssai.gov.in/upload/advisories/2021/10/6156936ac80bbOrder_License_Number_Print_01_10_2021.pdf). MRP: [government note](https://www.business-standard.com/article/government-press-release/mrp-of-food-items-117121900652_1.html)
- Privacy law: main duties start around mid-May 2027 ([rules](https://static.pib.gov.in/WriteReadData/specificdocs/documents/2025/nov/doc20251117695301.pdf)); search summaries differ by a day, so check the Gazette
