// Catalogue search core (pure): parse what the user typed, then find and rank products deterministically.
// - A barcode-shaped query is NOT searched by name: it goes through the shared barcode discovery.
// - A pack size ("200g", "1.5 kg", "೨೦೦ ಗ್ರಾಂ") is parsed out of the text and kept apart from the name/variant words.
// - Matching is token-based and script-safe (Kannada letters and marks are kept). Spelling variation is tolerated in
//   bounded ways (prefix, spacing, one typo on long words); a typo-match is flagged "fuzzy", ranked lower and never
//   presented as an exact identity. Search results identify nothing: the user still picks, and the barcode decides.
import type { CatalogueProduct } from "@/types/catalogue";
import { checkBarcode, cleanCode } from "./barcode";
import { normalizeText, parsePack, samePack, tokens, type Pack } from "./normalise";

export type ParsedQuery =
  | { kind: "empty" }
  | { kind: "barcode"; code: string }
  | { kind: "bad_barcode"; code: string; reason: "bad_check_digit" | "invalid" }
  /** `tokens` may be empty when only a pack size was typed: a name is still needed. */
  | { kind: "text"; tokens: string[]; pack: Pack | null; packText: string | null };

const UNIT_WORD = String.raw`[\p{L}\p{M}.]{1,12}`;
const PACK_IN_TEXT = new RegExp(String.raw`(?<![\p{L}\p{M}\p{N}.])((?:\d{1,3}\s*[x×]\s*)?\d{1,6}(?:\.\d{1,3})?\s*${UNIT_WORD})(?![\p{L}\p{M}\p{N}])`, "gu");

export function parseQuery(raw: string): ParsedQuery {
  const q = raw.normalize("NFC").replace(/[೦-೯]/g, (d) => String("೦೧೨೩೪೫೬೭೮೯".indexOf(d))).replace(/\s+/g, " ").trim();
  if (q.length < 2) return { kind: "empty" };
  const digits = cleanCode(q);
  if (/^\d{8,14}$/.test(digits)) {
    const c = checkBarcode(digits);
    if (c.kind === "gtin" || c.kind === "store_internal") return { kind: "barcode", code: c.code };
    return { kind: "bad_barcode", code: digits, reason: c.kind === "bad_check_digit" ? "bad_check_digit" : "invalid" };
  }
  let pack: Pack | null = null;
  let packText: string | null = null;
  let rest = q;
  for (const m of q.matchAll(PACK_IN_TEXT)) {
    const p = parsePack(m[1]);
    if (p.qty) {
      pack = p;
      packText = m[1].trim();
      rest = q.replace(m[1], " ");
      break;
    }
  }
  return { kind: "text", tokens: tokens(rest), pack, packText };
}

// ---------- matching ----------
export type Quality = "exact" | "prefix" | "compact" | "fuzzy";
const Q: Record<Quality, number> = { exact: 4, prefix: 3, compact: 2, fuzzy: 1 };

/** Optimal-string-alignment distance ≤ 1 (one insert, delete, substitute or adjacent swap). */
export function withinOneEdit(a: string, b: string): boolean {
  const x = [...a];
  const y = [...b];
  if (Math.abs(x.length - y.length) > 1) return false;
  let i = 0;
  while (i < x.length && i < y.length && x[i] === y[i]) i++;
  if (i === x.length && i === y.length) return true;
  const rx = x.slice(i);
  const ry = y.slice(i);
  if (rx.length === ry.length) return rx.slice(1).join("") === ry.slice(1).join("") || (rx[0] === ry[1] && rx[1] === ry[0] && rx.slice(2).join("") === ry.slice(2).join(""));
  const [long, short] = rx.length > ry.length ? [rx, ry] : [ry, rx];
  return long.slice(1).join("") === short.join("");
}

/** `typing`: the last word may still be half-typed, so even one character is accepted as a prefix. */
function tokenQuality(tok: string, hay: string[], compact: string, typing: boolean): Quality | null {
  if (hay.includes(tok)) return "exact";
  if (([...tok].length >= 2 || typing) && hay.some((h) => h.startsWith(tok))) return "prefix";
  if ([...tok].length >= 4 && compact.includes(tok)) return "compact";
  if ([...tok].length >= 5 && hay.some((h) => withinOneEdit(tok, h))) return "fuzzy";
  return null;
}

export interface Ranked {
  product: CatalogueProduct;
  quality: Quality;
  /** How the product's pack compares with the pack typed in the query; null when none was typed. */
  pack: "same" | "different" | "unknown" | null;
}

/** Every query token must match somewhere in brand/name/variant. Deterministic order: pack, quality, brand bonus, text. */
export function rankProducts(products: CatalogueProduct[], q: Extract<ParsedQuery, { kind: "text" }>): Ranked[] {
  if (!q.tokens.length) return [];
  const out: (Ranked & { score: number; key: string })[] = [];
  for (const p of products) {
    const hay = tokens(`${p.brand} ${p.name} ${p.variant}`);
    const compact = hay.join("");
    const brandTokens = new Set(tokens(p.brand));
    let min = 4;
    let score = 0;
    let ok = true;
    for (const [i, tok] of q.tokens.entries()) {
      const tq = tokenQuality(tok, hay, compact, i === q.tokens.length - 1);
      if (!tq) {
        ok = false;
        break;
      }
      min = Math.min(min, Q[tq]);
      score += Q[tq] * 10 + (brandTokens.has(tok) ? 3 : 0);
    }
    if (!ok) continue;
    const quality = (Object.keys(Q) as Quality[]).find((k) => Q[k] === min)!;
    const pk = q.pack ? samePack(q.pack, parsePack(`${p.netQty}${p.netUnit}`)) : undefined;
    const pack = q.pack ? (pk === true ? "same" : pk === false ? "different" : "unknown") : null;
    out.push({ product: p, quality, pack, score, key: normalizeText(`${p.brand} ${p.name} ${p.variant}`) });
  }
  const packRank = { same: 0, unknown: 1, different: 2, null: 1 } as const;
  return out
    .sort((a, b) => packRank[String(a.pack) as keyof typeof packRank] - packRank[String(b.pack) as keyof typeof packRank] || Q[b.quality] - Q[a.quality] || b.score - a.score || a.key.localeCompare(b.key) || Number(a.product.netQty) - Number(b.product.netQty) || a.product.id.localeCompare(b.product.id))
    .map(({ product, quality, pack }) => ({ product, quality, pack }));
}

/** The few characters sent to the database to narrow rows (the ranking above does the real matching). */
export function dbTerms(q: Extract<ParsedQuery, { kind: "text" }>, max = 3): string[] {
  return [...new Set(q.tokens.filter((t) => [...t].length >= 2))]
    .sort((a, b) => [...b].length - [...a].length)
    .slice(0, max)
    .map((t) => [...t].slice(0, 3).join(""));
}
