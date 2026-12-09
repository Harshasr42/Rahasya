# Retail Connect — scope (2026-12-06)

RAHASYA Retail Connect is a **simulated store counter**. It never claims a live POS connection.

## Works now
- Billing counter: scan/type barcodes (check digit by symbology; store-internal 20–29 codes accepted and found in the
  demo item master), repeat scan raises the quantity, remove with Undo, name and price an unknown item by hand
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
