// Identity classifier (pure, deterministic). Decides how sure we are that a candidate IS the product in the user's
// hand, and records why. Built on resolveIdentity (src/nutrition/identity.ts). Rules:
// - "exact" needs the SAME canonical GTIN as the scan AND a coherent record (brand + name) AND no conflicting evidence.
// - Without a scanned barcode nothing is ever "exact": the best a text match can be is "likely".
// - Missing information is never treated as agreement; a stated conflict is never ignored.
// - Candidates from different sources that share a GTIN are compared, never merged; if they disagree → "ambiguous".
import type { IdentityVerdict, ProductCandidate } from "@/contracts/candidate";
import { resolveIdentity, type IdentityInput, type Market } from "@/nutrition/identity";
import { checkBarcode } from "./barcode";
import { normalizeText, parsePack, sameGtin, samePack, tokens } from "./normalise";

/** Same item: canonical GTIN equality, or identical digits for a store-internal code. */
export const sameItem = (a: string | null | undefined, b: string | null | undefined) => !!a && !!b && (a === b || sameGtin(a, b));

export interface IdentityRequest {
  /** The code as scanned or typed. */
  barcode?: string | null;
  /** Optional extra evidence (label text, what the user typed). A scan alone carries none. */
  name?: string | null;
  brand?: string | null;
  variant?: string | null;
  packText?: string | null;
  /** The market the user shops in; a record sold only elsewhere is "different_market". null = do not check. */
  expectedMarket?: Market | null;
}

export interface Verdict {
  verdict: IdentityVerdict;
  reasons: string[];
}

const has = (s: string | null | undefined) => normalizeText(s) !== "";

function toInput(c: ProductCandidate): IdentityInput {
  return { barcode: c.barcode, name: c.name, brand: c.brand, variant: c.variant, packQty: c.packQty, packUnit: c.packUnit, countriesTags: c.countriesTags };
}
function reqInput(r: IdentityRequest): IdentityInput {
  const p = parsePack(r.packText);
  return { barcode: r.barcode, name: r.name, brand: r.brand, variant: r.variant, packQty: p.qty, packUnit: p.unit };
}

export function classifyCandidate(req: IdentityRequest, c: ProductCandidate): Verdict {
  const reasons: string[] = [];
  const hasText = has(req.name) || has(req.brand);

  if (!req.barcode) {
    // Text evidence only: never exact.
    if (!hasText) return { verdict: "insufficient", reasons: ["no_request_evidence"] };
    if (!has(c.name) || !has(c.brand)) return { verdict: "insufficient", reasons: ["candidate_identity_incomplete"] };
    const r = resolveIdentity(reqInput(req), toInput(c));
    if (r.reasons.includes("variant_differs")) return { verdict: "different_variant", reasons: r.reasons };
    if (r.reasons.includes("pack_differs")) return { verdict: "different_pack", reasons: r.reasons };
    if (r.reasons.includes("market_differs")) return { verdict: "different_market", reasons: r.reasons };
    if (r.status === "NO_MATCH") return { verdict: "none", reasons: r.reasons };
    return { verdict: "likely", reasons: ["no_barcode_evidence", ...r.reasons] };
  }

  // Barcode scanned.
  const rk = checkBarcode(req.barcode).kind;
  if (rk !== "gtin" && rk !== "store_internal") return { verdict: "insufficient", reasons: ["request_barcode_invalid"] };
  if (!c.barcode) return { verdict: "insufficient", reasons: ["candidate_has_no_barcode"] };
  if (!sameItem(req.barcode, c.barcode)) return { verdict: "none", reasons: ["returned_code_differs"] };

  // Same item number. Is the RECORD itself a coherent identity?
  if (!has(c.brand) && !has(c.name)) return { verdict: "insufficient", reasons: ["barcode_only_record"] };
  if (!has(c.brand) || !has(c.name)) return { verdict: "likely", reasons: [!has(c.brand) ? "brand_missing" : "name_missing"] };

  // Conflicts between the record and any extra evidence the request carries.
  if (hasText || has(req.variant) || has(req.packText)) {
    const r = resolveIdentity(reqInput(req), toInput(c));
    if (r.reasons.includes("variant_differs")) return { verdict: "different_variant", reasons: r.reasons };
    if (r.reasons.includes("pack_differs")) return { verdict: "different_pack", reasons: r.reasons };
    if (r.reasons.includes("brand_differs")) return { verdict: "ambiguous", reasons: r.reasons };
    if (r.reasons.includes("market_differs")) return { verdict: "different_market", reasons: r.reasons };
    if (hasText && has(req.name) && has(req.brand) && !tokensCompatible(req.name, c.name)) return { verdict: "ambiguous", reasons: ["name_differs"] };
  }
  if (req.expectedMarket && c.market !== "UNKNOWN" && c.market !== req.expectedMarket) return { verdict: "different_market", reasons: ["market_differs"] };

  if (c.market === "UNKNOWN") reasons.push("market_not_stated");
  if (!c.packQty) reasons.push("pack_not_stated");
  return { verdict: "exact", reasons: ["barcode_equal", ...reasons] };
}

/** One name contains the other's tokens (brand words may be repeated in one and not the other). */
function tokensCompatible(a: string | null | undefined, b: string | null | undefined): boolean {
  const ta = new Set(tokens(a));
  const tb = new Set(tokens(b));
  if (!ta.size || !tb.size) return false;
  const [small, big] = ta.size <= tb.size ? [ta, tb] : [tb, ta];
  return [...small].every((t) => big.has(t));
}

/** Do two candidates carrying the same GTIN describe the same item? Different answers are conflicts, never merged. */
export function sourcesAgree(a: ProductCandidate, b: ProductCandidate): { agree: boolean; reasons: string[] } {
  const reasons: string[] = [];
  if (has(a.brand) && has(b.brand) && normalizeText(a.brand) !== normalizeText(b.brand)) reasons.push("sources_disagree_brand");
  const wholeA = `${a.brand ?? ""} ${a.name ?? ""}`;
  const wholeB = `${b.brand ?? ""} ${b.name ?? ""}`;
  if (has(a.name) && has(b.name) && !tokensCompatible(wholeA, wholeB)) reasons.push("sources_disagree_name");
  if (has(a.variant) && has(b.variant) && normalizeText(a.variant) !== normalizeText(b.variant)) reasons.push("sources_disagree_variant");
  if (samePack({ qty: a.packQty, unit: a.packUnit, count: a.packCount }, { qty: b.packQty, unit: b.packUnit, count: b.packCount }) === false) reasons.push("sources_disagree_pack");
  return { agree: reasons.length === 0, reasons };
}

export interface Group {
  /** Index of the lead candidate (lowest index = highest-priority source) and of every candidate that agrees with it. */
  lead: number;
  members: number[];
  verdict: IdentityVerdict;
  reasons: string[];
}
export interface SetResolution {
  verdict: IdentityVerdict;
  reasons: string[];
  /** Groups the user may have to choose between (one group = one distinct product). Sorted: best verdict first. */
  groups: Group[];
}

const RANK: Record<IdentityVerdict, number> = { exact: 0, likely: 1, ambiguous: 2, different_variant: 3, different_pack: 4, different_market: 5, insufficient: 6, none: 7 };

/** Candidates must arrive in source-priority order. Per-candidate verdicts, grouped by agreement, then one overall verdict. */
export function resolveCandidates(req: IdentityRequest, candidates: ProductCandidate[]): SetResolution {
  const per = candidates.map((c) => classifyCandidate(req, c));
  // Group candidates that share a canonical GTIN and agree on identity; the rest stay separate groups.
  const groups: Group[] = [];
  const conflictReasons = new Set<string>();
  candidates.forEach((c, i) => {
    if (per[i].verdict === "none") return; // a record for a different code is not a candidate for this scan
    const g = groups.find((x) => {
      const l = candidates[x.lead];
      if (!sameItem(l.barcode, c.barcode)) return false;
      const a = sourcesAgree(l, c);
      a.reasons.forEach((r) => conflictReasons.add(r));
      return a.agree;
    });
    if (g) g.members.push(i);
    else groups.push({ lead: i, members: [i], verdict: per[i].verdict, reasons: per[i].reasons });
  });
  if (!groups.length) return { verdict: "none", reasons: per.length ? ["no_candidate_matches_scan"] : ["no_candidates"], groups: [] };
  groups.sort((a, b) => RANK[a.verdict] - RANK[b.verdict] || a.lead - b.lead);
  const best = groups[0];
  // Two distinct groups both claiming the scan = the user must choose; the same GTIN with disagreeing sources too.
  const contenders = groups.filter((g) => g.verdict === "exact" || g.verdict === "likely");
  if (contenders.length > 1) return { verdict: "ambiguous", reasons: ["multiple_candidates", ...conflictReasons], groups };
  if (best.verdict === "exact" && conflictReasons.size) return { verdict: "ambiguous", reasons: ["multiple_candidates", ...conflictReasons], groups };
  return { verdict: best.verdict, reasons: best.reasons, groups };
}
