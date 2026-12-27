// SAMPLE MODE ONLY. The simulated store's item master: real Indian product barcodes, store shelf names and SIMULATED prices.
// No nutrition here — nutrition always comes from the shared lookup pipeline (catalogue → Open Food Facts).
import type { StoreItem } from "./basket";

export const STORE = { name: "RAHASYA Demo Mart", city: "Bengaluru" } as const;

export const ITEM_MASTER: StoreItem[] = [
  { barcode: "7622202818332", name: "Cadbury Dairy Milk", category: "Chocolate", pricePaise: 4000 },
  { barcode: "8909106018327", name: "Boost sachet", category: "Health drink", pricePaise: 1000 },
  // Not on Open Food Facts → demonstrates "Product information unavailable" + photograph fallback.
  { barcode: "8902579000738", name: "Frooti", category: "Beverage", pricePaise: 2000 },
  { barcode: "8901063139374", name: "Britannia Bourbon 60 g", category: "Biscuits", pricePaise: 2000 },
  // Store-internal code (EAN-13 prefix 20–29, S3): accepted and found in the item master, never rejected as a typo.
  { barcode: "2001000000050", name: "Store-packed groundnuts 500 g", category: "Loose / store-packed", pricePaise: 9000 },
  { barcode: "8901063093287", name: "Britannia Good Day Cashew 200 g", category: "Biscuits", pricePaise: 5000 },
];
