// Bill line name → product CANDIDATES (never an identity). Pure and deterministic; the route and sample mode inject the
// sources. Order per line: catalogue, then Open Food Facts text search with the printed name, then with the model's
// suggested reading. Nothing here is used until the user taps "Yes" on a candidate.
// - score(): name/brand tokens, abbreviation prefixes ("BRIT" ~ Britannia, "BSCT" ~ biscuit) and pack agreement. A pack
//   that disagrees disqualifies the candidate. One word is never enough, and without a brand word every word must fit.
// - Statuses: suggested (one clearly ahead), choose (2–3 close), unidentified, not_food (only when the bill reader said
//   is_food === false), pending_retry (a source was busy or failed: never reported as "not found").
// There is no "loose" status: an unbranded line (e.g. ATTA) stays unidentified until the user says it has no packet.
import type { ProductCandidate } from "@/contracts/candidate";
import { normalizeText, parsePack, samePack, tokens, type Pack } from "@/products/normalise";
import { parseQuery } from "@/products/search";
import type { CatalogueProduct } from "@/types/catalogue";

export interface BillLineIn {
  name: string;
  suggestedName: string | null;
  packText: string | null;
  isFood: boolean | null;
}
export interface MatchCandidate {
  source: "catalogue" | "off_search";
  /** A valid GTIN for OFF candidates (mapSearchHit drops the rest); the catalogue's barcode when it has one. */
  barcode: string | null;
  catalogueId: string | null;
  brand: string | null;
  name: string | null;
  variant: string | null;
  packText: string | null;
  score: number;
  /** Catalogue candidates carry their public record, so a confirmed pick needs no second lookup. */
  catalogue?: CatalogueProduct;
}
export type IdentifyStatus = "suggested" | "choose" | "unidentified" | "not_food" | "pending_retry";
export interface IdentifyResult {
  status: IdentifyStatus;
  candidates: MatchCandidate[];
}
export type OffSearch = (q: string) => Promise<{ kind: "ok"; candidates: ProductCandidate[] } | { kind: "busy" }>;
export interface IdentifyDeps {
  /** null = the catalogue could not be read (treated like a busy source). */
  catalogue: (q: string) => Promise<CatalogueProduct[] | null>;
  off: OffSearch;
}

const MIN_SCORE = 0.5;
const CLOSE = 0.15;
const STOP = new Set(["pc", "pcs", "nos", "no", "pkt", "pack", "pouch", "box", "bottle", "jar", "x"]);

export const lineKey = (l: Pick<BillLineIn, "name" | "packText">) => normalizeText(`${l.name} ${l.packText ?? ""}`);

function billTokens(text: string): { toks: string[]; pack: Pack | null } {
  const q = parseQuery(text);
  if (q.kind !== "text") return { toks: [], pack: null };
  return { toks: [...new Set(q.tokens.filter((t) => /\p{L}/u.test(t) && [...t].length >= 2 && !STOP.has(t)))], pack: q.pack };
}

const isSubsequence = (short: string, long: string) => {
  let i = 0;
  for (const ch of long) if (ch === short[i]) i++;
  return i === short.length;
};
/** 3 exact, 2 prefix either way ("brit" ~ "britannia", "chocolate" ~ "choco"), 1 abbreviation skeleton ("bsct" ~ "biscuit"), 0 none. */
function tokenMatch(tok: string, hay: string[]): number {
  if (hay.includes(tok)) return 3;
  if (tok.length >= 3 && hay.some((h) => h.startsWith(tok) || (h.length >= 4 && tok.startsWith(h)))) return 2;
  if (tok.length >= 3 && hay.some((h) => h[0] === tok[0] && tok.length * 2 >= h.length && isSubsequence(tok, h))) return 1;
  return 0;
}

type Cand = Omit<MatchCandidate, "score"> & { pack: Pack };

/** null = not a candidate for this bill text. */
export function score(text: string, linePackText: string | null, c: Pick<Cand, "brand" | "name" | "variant" | "pack">): number | null {
  const { toks, pack: namePack } = billTokens(text);
  if (toks.length < 2) return null; // one word is never enough
  const hay = tokens(`${c.brand ?? ""} ${c.name ?? ""} ${c.variant ?? ""}`);
  const brandHay = tokens(c.brand);
  let sum = 0;
  let matched = 0;
  let brandHit = false;
  for (const t of toks) {
    const q = tokenMatch(t, hay);
    if (!q) continue;
    matched++;
    sum += q;
    if (brandHay.length && tokenMatch(t, brandHay)) brandHit = true;
  }
  if (matched < 2 || (!brandHit && matched < toks.length)) return null;
  const printed = parsePack(linePackText);
  const linePack = printed.qty ? printed : namePack;
  const same = linePack ? samePack(linePack, c.pack) : null;
  if (same === false) return null; // a different pack is a different product
  const s = sum / (3 * toks.length) + (brandHit ? 0.1 : 0) + (same ? 0.1 : 0);
  return Math.round(s * 1000) / 1000;
}

const fromCatalogue = (p: CatalogueProduct): Cand => ({
  source: "catalogue",
  barcode: p.barcode,
  catalogueId: p.id,
  brand: p.brand || null,
  name: p.name,
  variant: p.variant || null,
  packText: `${p.netQty} ${p.netUnit}`,
  pack: parsePack(`${p.netQty} ${p.netUnit}`),
  catalogue: p,
});
const fromOff = (p: ProductCandidate): Cand => ({
  source: "off_search",
  barcode: p.barcode,
  catalogueId: null,
  brand: p.brand,
  name: p.name,
  variant: p.variant,
  packText: p.packText,
  pack: { qty: p.packQty, unit: p.packUnit, count: p.packCount },
});
const candKey = (c: Pick<MatchCandidate, "catalogueId" | "barcode">) => (c.catalogueId ? `c:${c.catalogueId}` : `b:${c.barcode}`);

/** Rank candidates for one text; deterministic tie-break on the candidate key. */
export function classify(text: string, line: Pick<BillLineIn, "packText">, cands: Cand[]): MatchCandidate[] {
  const seen = new Set<string>();
  const scored: MatchCandidate[] = [];
  for (const c of cands) {
    const k = candKey(c);
    if (seen.has(k)) continue;
    seen.add(k);
    const sc = score(text, line.packText, c);
    if (sc === null || sc < MIN_SCORE) continue;
    const { source, barcode, catalogueId, brand, name, variant, packText, catalogue } = c;
    scored.push({ source, barcode, catalogueId, brand, name, variant, packText, score: sc, ...(catalogue ? { catalogue } : {}) });
  }
  return scored.sort((a, b) => b.score - a.score || candKey(a).localeCompare(candKey(b)));
}

export function decide(ranked: MatchCandidate[]): IdentifyResult | null {
  if (!ranked.length) return null;
  if (ranked.length === 1 || ranked[0].score - ranked[1].score >= CLOSE) return { status: "suggested", candidates: [ranked[0]] };
  return { status: "choose", candidates: ranked.filter((c) => ranked[0].score - c.score < CLOSE).slice(0, 3) };
}

async function identifyOne(line: BillLineIn, deps: IdentifyDeps): Promise<IdentifyResult> {
  if (line.isFood === false) return { status: "not_food", candidates: [] };
  let busy = false;
  for (const text of [line.name, line.suggestedName].filter((x): x is string => Boolean(x))) {
    if (billTokens(text).toks.length < 2) continue; // nothing to search with (e.g. "ATTA"): no lookup spent
    const cat = await deps.catalogue(text);
    if (cat === null) busy = true;
    const catCands = (cat ?? []).map(fromCatalogue);
    const first = decide(classify(text, line, catCands));
    if (first) return first;
    const off = await deps.off(text);
    if (off.kind === "busy") {
      busy = true;
      continue;
    }
    const both = decide(classify(text, line, [...catCands, ...off.candidates.map(fromOff)]));
    if (both) return both;
  }
  return { status: busy ? "pending_retry" : "unidentified", candidates: [] };
}

/** Repeated or equivalent lines are looked up once; at most `concurrency` lines are in flight. Results keep input order. */
export async function identifyBill(lines: BillLineIn[], deps: IdentifyDeps, concurrency = 2): Promise<IdentifyResult[]> {
  const unique = new Map<string, BillLineIn>();
  for (const l of lines) if (!unique.has(lineKey(l))) unique.set(lineKey(l), l);
  const keys = [...unique.keys()];
  const out = new Map<string, IdentifyResult>();
  let i = 0;
  const worker = async () => {
    while (i < keys.length) {
      const k = keys[i++];
      out.set(k, await identifyOne(unique.get(k)!, deps));
    }
  };
  await Promise.all(Array.from({ length: Math.min(concurrency, keys.length) }, worker));
  return lines.map((l) => out.get(lineKey(l))!);
}

/** "Britannia Marie Gold · 250 g" — display only. */
export const candidateLabel = (c: Pick<MatchCandidate, "brand" | "name" | "variant" | "packText">) =>
  [[c.brand, c.name, c.variant].filter(Boolean).join(" "), c.packText].filter(Boolean).join(" · ");
