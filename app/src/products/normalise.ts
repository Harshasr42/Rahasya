// Identity normalisation shared by search, the candidate contract and the identity engine. Pure; no network.
// Text keeps every letter, digit and combining mark of ANY script (Kannada vowel signs and viramas included); only
// Latin diacritics (U+0300–U+036F) are folded, so "Nestlé" = "Nestle" while "ಪಾರ್ಲೆ" is never reduced or emptied.
import Decimal from "decimal.js";
import { checkBarcode, upcEToUpcA } from "./barcode";

const KANNADA_DIGITS = "೦೧೨೩೪೫೬೭೮೯";

/** Case-folded, accent-folded (Latin only), punctuation → space, whitespace collapsed. Idempotent. */
export function normalizeText(s: string | null | undefined): string {
  if (!s) return "";
  const digits = s.replace(/[೦-೯]/g, (d) => String(KANNADA_DIGITS.indexOf(d)));
  return digits
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .normalize("NFC")
    .toLowerCase()
    .replace(/[^\p{L}\p{M}\p{N}]+/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export const tokens = (s: string | null | undefined): string[] => normalizeText(s).split(" ").filter(Boolean);

/** Open Food Facts brand strings carry a language prefix ("xx:Parle") and may list several brands. First brand only. */
export function cleanBrand(s: string | null | undefined): string | null {
  const first = (s ?? "").split(",")[0]?.trim().replace(/^[a-z]{2,3}:/i, "").trim();
  return first ? first : null;
}

// ---------- barcodes ----------
/** One canonical form per GTIN: 14 digits (UPC-E expanded, zero-padded). null when not a valid GTIN. */
export function canonicalGtin(raw: string): string | null {
  const c = checkBarcode(raw);
  if (c.kind !== "gtin") return null;
  const core = c.symbology === "upce" ? upcEToUpcA(c.code) : c.code;
  return core ? core.padStart(14, "0") : null;
}
export const sameGtin = (a: string | null | undefined, b: string | null | undefined): boolean => {
  if (!a || !b) return false;
  const ca = canonicalGtin(a);
  const cb = canonicalGtin(b);
  return ca !== null && ca === cb;
};

// ---------- pack size ----------
export interface Pack {
  /** Decimal string of ONE unit's quantity in g or ml; null when the text states no usable quantity and unit. */
  qty: string | null;
  unit: "g" | "ml" | null;
  /** "6 x 60 g" → 6. null = a single pack. */
  count: number | null;
}
const UNITS: Record<string, { unit: "g" | "ml"; mul: number }> = {
  g: { unit: "g", mul: 1 }, gm: { unit: "g", mul: 1 }, gms: { unit: "g", mul: 1 }, gram: { unit: "g", mul: 1 }, grams: { unit: "g", mul: 1 }, ಗ್ರಾಂ: { unit: "g", mul: 1 },
  kg: { unit: "g", mul: 1000 }, kgs: { unit: "g", mul: 1000 }, kilo: { unit: "g", mul: 1000 }, ಕೆಜಿ: { unit: "g", mul: 1000 }, ಕಿಲೋ: { unit: "g", mul: 1000 },
  ml: { unit: "ml", mul: 1 }, millilitre: { unit: "ml", mul: 1 }, milliliter: { unit: "ml", mul: 1 }, ಮಿಲಿ: { unit: "ml", mul: 1 }, ಮಿಲೀ: { unit: "ml", mul: 1 },
  l: { unit: "ml", mul: 1000 }, ltr: { unit: "ml", mul: 1000 }, litre: { unit: "ml", mul: 1000 }, liter: { unit: "ml", mul: 1000 }, ಲೀಟರ್: { unit: "ml", mul: 1000 }, ಲೀ: { unit: "ml", mul: 1000 },
};
const NUM = String.raw`(\d{1,6}(?:\.\d{1,3})?)`;
const UNIT = String.raw`([\p{L}\p{M}]{1,12})`;
const PACK_RE = new RegExp(String.raw`^(?:(\d{1,3})\s*[x×]\s*)?${NUM}\s*${UNIT}$`, "u");

/** "60g", "1.5 kg", "6 x 60 g", "ಮಿಲಿ". A number with no unit ("70") is NOT a pack size: qty/unit stay null. */
export function parsePack(text: string | null | undefined): Pack {
  const none: Pack = { qty: null, unit: null, count: null };
  if (!text) return none;
  const t = text.replace(/[೦-೯]/g, (d) => String(KANNADA_DIGITS.indexOf(d))).normalize("NFC").trim().toLowerCase().replace(/[.](?=[\p{L}\p{M}])/gu, "");
  const m = PACK_RE.exec(t);
  if (!m) return none;
  const u = UNITS[m[3]];
  if (!u) return none;
  let q: Decimal;
  try {
    q = new Decimal(m[2]).mul(u.mul);
  } catch {
    return none;
  }
  if (!q.gt(0) || q.gt(100000)) return none;
  const count = m[1] ? Number(m[1]) : null;
  return { qty: q.toFixed(), unit: u.unit, count: count && count > 1 ? count : null };
}

export function samePack(a: Pick<Pack, "qty" | "unit" | "count">, b: Pick<Pack, "qty" | "unit" | "count">): boolean | null {
  if (!a.qty || !a.unit || !b.qty || !b.unit) return null; // unknown on a side: never "same", never "different"
  return a.unit === b.unit && new Decimal(a.qty).eq(b.qty) && (a.count ?? 1) === (b.count ?? 1);
}
