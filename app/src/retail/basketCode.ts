// The basket inside the customer's QR: /basket#1.<count>.<item>.<item>…  Everything after # stays on the phone that opens
// it. An item is a barcode ("8901063139374"), a loose item ("lRice") or a packet known only by name ("pChikki"), then
// "-2" (how many) or "-250g". Barcode packets carry no name: name and nutrition come from our own lookup.
// No price, shop, customer or family field exists here. Reading treats the code as untrusted: one bad item refuses it whole,
// and the count catches a code that was cut short, so an item can never go missing quietly.
import Decimal from "decimal.js";
import { z } from "zod";
import { gtinValid } from "@/lib/productView";
import { checkBarcode } from "@/products/barcode";
import { isLoose, QtyZ, type Line } from "./basket";

/** Longest code a phone camera still reads easily: about 97×97 squares with the address. Bigger bills use a link. */
export const CODE_MAX = 760;
/** Items in one QR; also what one lookup request takes. */
export const ITEMS_MAX = 80;
const READ_MAX = 4096;
const NAME_MAX = 40;
// Control, bidirectional-override and zero-width-space characters, and angle brackets. ZWJ/ZWNJ stay: Kannada needs them.
const BAD = /[\u0000-\u001f\u007f-\u009f\u200b\u200e\u200f\u2028-\u202e\u2066-\u2069\ufeff<>]/;
const NameZ = z.string().min(1).max(NAME_MAX).refine((s) => s === s.trim() && !BAD.test(s));

export interface CodeItem {
  code: string | null;
  /** Only for items no lookup can name. */
  name: string | null;
  loose: boolean;
  qty: number;
  weight: { amount: string; unit: "g" | "ml" } | null;
}

function cleanName(raw: string): string {
  const s = raw.replace(new RegExp(BAD, "g"), "").replace(/\s+/g, " ").trim();
  return (s.length <= NAME_MAX ? s : `${s.slice(0, NAME_MAX - 1).replace(/[\ud800-\udbff]$/, "").trimEnd()}…`) || "?";
}
const escapeName = (s: string) => encodeURIComponent(s).replace(/[-.~*_]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`);

export type Encoded = { ok: true; code: string } | { ok: false; reason: "empty" | "too_big" };
/** `max` is larger only for a code kept inside a private link. */
export function encodeBasket(lines: Line[], max = CODE_MAX): Encoded {
  if (!lines.length) return { ok: false, reason: "empty" };
  const items = lines.map((l) => {
    const known = gtinValid(l.barcode) && checkBarcode(l.barcode).kind === "gtin";
    const record = l.lookup.k === "nutrition" || l.lookup.k === "no_nutrition" ? l.lookup.product?.name : null;
    const name = l.item?.name || l.manualName || record || l.barcode;
    const loose = isLoose(l) || l.lookup.k === "loose";
    const sold = l.bill?.soldWeight;
    const amount = sold ? `-${Decimal.max(1, new Decimal(sold.amount).toDecimalPlaces(0, Decimal.ROUND_HALF_UP))}${sold.unit}` : l.qty > 1 ? `-${l.qty}` : "";
    return `${known ? l.barcode : `${loose ? "l" : "p"}${escapeName(cleanName(name))}`}${amount}`;
  });
  const code = `1.${items.length}.${items.join(".")}`;
  return code.length > max || (max === CODE_MAX && items.length > ITEMS_MAX) ? { ok: false, reason: "too_big" } : { ok: true, code };
}

const ITEM = /^(?:(\d{8}|\d{12,14})|([lp])([^-]{1,400}))(?:-(\d{1,2})|-(\d{1,6})(g|ml))?$/;
function readItem(raw: string): CodeItem | null {
  const m = ITEM.exec(raw);
  if (!m) return null;
  const [, code, kind, rawName, qty, amount, unit] = m;
  if (code && !gtinValid(code)) return null;
  let name: string | null = null;
  if (rawName) {
    try {
      name = decodeURIComponent(rawName);
    } catch {
      return null;
    }
    if (!NameZ.safeParse(name).success) return null;
  }
  const n = QtyZ.safeParse(qty ? Number(qty) : 1);
  if (!n.success || (amount && (Number(amount) < 1 || Number(amount) > 100_000))) return null;
  return { code: code ?? null, name, loose: kind === "l", qty: n.data, weight: amount ? { amount: String(Number(amount)), unit: unit as "g" | "ml" } : null };
}

export type Decoded = { k: "ok"; items: CodeItem[] } | { k: "empty" | "too_big" | "broken" };
/** `link`: a code from our own private link, which may be longer than a QR's. */
export function decodeBasket(hash: string, link = false): Decoded {
  const s = hash.replace(/^#/, "");
  if (!s) return { k: "empty" };
  if (!link && s.length > READ_MAX) return { k: "too_big" };
  const [version, count, ...raw] = s.split(".");
  if (version !== "1" || !/^[1-9]\d{0,2}$/.test(count ?? "") || Number(count) !== raw.length) return { k: "broken" };
  if (!link && raw.length > ITEMS_MAX) return { k: "too_big" };
  const items = raw.map(readItem);
  return items.every((i) => i !== null) ? { k: "ok", items } : { k: "broken" };
}
