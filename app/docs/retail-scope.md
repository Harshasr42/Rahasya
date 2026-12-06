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
