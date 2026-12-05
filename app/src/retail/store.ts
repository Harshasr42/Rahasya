// The SIMULATED store's item master: real Indian product barcodes, store shelf names and SIMULATED prices.
// No nutrition here — nutrition always comes from the shared lookup pipeline (catalogue → Open Food Facts).
import type { StoreItem } from "./basket";

export const STORE = { name: "RAHASYA Demo Mart", city: "Bengaluru", simulated: true } as const;

export const ITEM_MASTER: StoreItem[] = [
  { barcode: "8901063139374", name: "Britannia Bourbon 60 g", category: "Biscuits", pricePaise: 2000 },
  { barcode: "8901063093287", name: "Britannia Good Day Cashew 200 g", category: "Biscuits", pricePaise: 5000 },
  { barcode: "8901725016296", name: "Sunfeast Dark Fantasy Bourbon 108 g", category: "Biscuits", pricePaise: 4000 },
  { barcode: "8901058005233", name: "Nestlé KitKat Mini", category: "Chocolate", pricePaise: 1000 },
  { barcode: "8901719117183", name: "Parle Hide & Seek 100 g", category: "Biscuits", pricePaise: 3000 },
  // Real staging record that exists but carries no nutrition data → demonstrates "nutrition unavailable".
  { barcode: "8901234567890", name: "Store item 8901234567890", category: "Grocery", pricePaise: 4500 },
];
