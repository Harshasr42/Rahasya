// Barcode symbology (S3). Check digits are validated per symbology; store-internal codes (GS1 restricted-circulation
// prefixes 20–29 and short store item codes) are ACCEPTED and routed to the store item master, never rejected as typos.
// Alternate representations of the same GTIN are produced for lookups (UPC-A ↔ EAN-13 with a leading 0, GTIN-14 with
// leading zeros, UPC-E ↔ UPC-A). Pure; no network.

export type Symbology = "ean13" | "ean8" | "upca" | "upce" | "gtin14";

export type BarcodeCheck =
  | { kind: "gtin"; code: string; symbology: Symbology }
  /** GS1 restricted circulation (EAN-13 prefix 20–29) or a short in-store code: valid, but only the store knows it. */
  | { kind: "store_internal"; code: string; reason: "restricted_prefix" | "store_item_code" }
  | { kind: "bad_check_digit"; code: string; symbology: Symbology }
  | { kind: "invalid"; code: string; reason: "empty" | "not_digits" | "length" };

export const cleanCode = (s: string) => s.replace(/[\s-]/g, "");

/** GS1 mod-10 check digit over every digit except the last. */
export function gs1CheckDigit(body: string): number {
  let sum = 0;
  for (let i = body.length - 1, w = 3; i >= 0; i--, w = w === 3 ? 1 : 3) sum += Number(body[i]) * w;
  return (10 - (sum % 10)) % 10;
}
const gs1Ok = (code: string) => gs1CheckDigit(code.slice(0, -1)) === Number(code[code.length - 1]);

/** UPC-E (8 digits, number system 0 or 1) expanded to its UPC-A form, or null when not a valid UPC-E shape. */
export function upcEToUpcA(upce: string): string | null {
  if (!/^[01]\d{7}$/.test(upce)) return null;
  const ns = upce[0];
  const d = upce.slice(1, 7);
  const check = upce[7];
  const last = d[5];
  let mfr: string;
  let item: string;
  if (last <= "2") {
    mfr = d[0] + d[1] + last + "00";
    item = "00" + d[2] + d[3] + d[4];
  } else if (last === "3") {
    mfr = d[0] + d[1] + d[2] + "00";
    item = "000" + d[3] + d[4];
  } else if (last === "4") {
    mfr = d[0] + d[1] + d[2] + d[3] + "0";
    item = "0000" + d[4];
  } else {
    mfr = d.slice(0, 5);
    item = "0000" + last;
  }
  return ns + mfr + item + check;
}

export function checkBarcode(raw: string): BarcodeCheck {
  const code = cleanCode(raw);
  if (!code) return { kind: "invalid", code, reason: "empty" };
  if (!/^\d+$/.test(code)) return { kind: "invalid", code, reason: "not_digits" };
  // Short codes printed by a store's own system (PLU / item numbers, 4–7 digits) are looked up in the store master.
  if (code.length >= 4 && code.length <= 7) return { kind: "store_internal", code, reason: "store_item_code" };
  switch (code.length) {
    case 8: {
      if (gs1Ok(code)) return { kind: "gtin", code, symbology: "ean8" };
      const a = upcEToUpcA(code);
      if (a && gs1Ok(a)) return { kind: "gtin", code, symbology: "upce" };
      return { kind: "bad_check_digit", code, symbology: "ean8" };
    }
    case 12:
      return gs1Ok(code) ? { kind: "gtin", code, symbology: "upca" } : { kind: "bad_check_digit", code, symbology: "upca" };
    case 13: {
      const prefix = Number(code.slice(0, 2));
      // Restricted circulation: variable-measure / in-store numbers. Their check digit is not a typo signal we can trust
      // (price-embedded codes carry their own internal checks), so they are accepted and sent to the store master.
      if (prefix >= 20 && prefix <= 29) return { kind: "store_internal", code, reason: "restricted_prefix" };
      return gs1Ok(code) ? { kind: "gtin", code, symbology: "ean13" } : { kind: "bad_check_digit", code, symbology: "ean13" };
    }
    case 14:
      return gs1Ok(code) ? { kind: "gtin", code, symbology: "gtin14" } : { kind: "bad_check_digit", code, symbology: "gtin14" };
    default:
      return { kind: "invalid", code, reason: "length" };
  }
}

/**
 * Every representation of the same GTIN that a product database might have stored, most likely first. The input code
 * itself is always first. Never produces a different product: only zero-padding and UPC-E expansion.
 */
export function alternateCodes(raw: string): string[] {
  const c = checkBarcode(raw);
  if (c.kind !== "gtin") return c.kind === "store_internal" ? [c.code] : [];
  const out = new Set<string>([c.code]);
  let core = c.code;
  if (c.symbology === "upce") core = upcEToUpcA(c.code)!;
  // Strip leading zeros down to a 12-digit UPC-A or 13-digit EAN-13 where possible, then pad back up.
  const stripped = core.replace(/^0+/, "");
  for (const len of [13, 12, 14, 8]) {
    if (stripped.length <= len) {
      const padded = stripped.padStart(len, "0");
      if (len !== 8 || core.length === 8) out.add(padded);
    }
  }
  if (c.symbology === "upce") out.add(core);
  return [...out].filter((x) => checkBarcode(x).kind === "gtin");
}
