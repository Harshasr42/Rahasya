// Product identity: is this record the product that was asked for? Deterministic. A different flavour, pack size or
// market is never silently treated as the same product, and an unknown market stays UNKNOWN.
import { canonicalGtin, normalizeText, sameGtin } from "@/products/normalise";

export type IdentityStatus = "EXACT_MATCH" | "LIKELY_MATCH" | "AMBIGUOUS_MATCH" | "NO_MATCH" | "INSUFFICIENT_IDENTITY_DATA";
export type Market = "INDIA" | "OTHER" | "UNKNOWN";

export interface IdentityInput {
  barcode?: string | null;
  name?: string | null;
  brand?: string | null;
  variant?: string | null;
  packQty?: string | null;
  packUnit?: string | null;
  countriesTags?: string[];
}

/** GS1 check digit for GTIN-8 / 12 / 13 / 14. */
export function gtinValid(code: string | null | undefined): boolean {
  if (!code || !/^(\d{8}|\d{12,14})$/.test(code)) return false;
  const digits = code.split("").map(Number);
  const check = digits.pop() as number;
  const sum = digits.reverse().reduce((s, d, i) => s + d * (i % 2 === 0 ? 3 : 1), 0);
  return (10 - (sum % 10)) % 10 === check;
}

// Shared with search and the candidate contract: keeps Kannada letters and marks (the old ASCII-only rule emptied them).
const norm = normalizeText;
// Canonical GTIN equality (zero-padding, UPC-E); plain zero-stripped equality only for codes that are not valid GTINs.
const sameCode = (a: string, b: string) => (canonicalGtin(a) && canonicalGtin(b) ? sameGtin(a, b) : a.replace(/^0+/, "") === b.replace(/^0+/, ""));

export function marketOf(tags?: string[] | null): Market {
  if (!tags || !tags.length) return "UNKNOWN";
  return tags.includes("en:india") ? "INDIA" : "OTHER";
}

/** What a record must carry to be shown as a distinct, recommendable product. */
export function identityGaps(p: IdentityInput): string[] {
  const gaps: string[] = [];
  if (!norm(p.name)) gaps.push("name");
  if (!norm(p.brand)) gaps.push("brand");
  if (!norm(p.variant)) gaps.push("variant");
  if (!p.packQty || !p.packUnit) gaps.push("pack_size");
  return gaps;
}

export interface IdentityResult {
  status: IdentityStatus;
  reasons: string[];
  market: Market;
}

export function resolveIdentity(requested: IdentityInput, record: IdentityInput): IdentityResult {
  const reasons: string[] = [];
  const mReq = marketOf(requested.countriesTags);
  const mRec = marketOf(record.countriesTags);
  const market = mRec;
  const marketsDiffer = mReq !== "UNKNOWN" && mRec !== "UNKNOWN" && mReq !== mRec;
  const hasReq = !!requested.barcode || (!!norm(requested.name) && !!norm(requested.brand));
  if (!hasReq) return { status: "INSUFFICIENT_IDENTITY_DATA", reasons: ["requested_identity_incomplete"], market };

  const nameEq = !!norm(requested.name) && norm(requested.name) === norm(record.name);
  const brandEq = !!norm(requested.brand) && norm(requested.brand) === norm(record.brand);
  const vKnown = !!norm(requested.variant) && !!norm(record.variant);
  const vEq = norm(requested.variant) === norm(record.variant);
  const pKnown = !!requested.packQty && !!requested.packUnit && !!record.packQty && !!record.packUnit;
  const pEq = pKnown && Number(requested.packQty) === Number(record.packQty) && norm(requested.packUnit) === norm(record.packUnit);

  if (requested.barcode && record.barcode) {
    if (!sameCode(requested.barcode, record.barcode)) {
      return { status: "NO_MATCH", reasons: nameEq && brandEq ? ["barcode_differs", "same_name_different_barcode"] : ["barcode_differs"], market };
    }
    if (vKnown && !vEq) reasons.push("variant_differs");
    if (pKnown && !pEq) reasons.push("pack_differs");
    if (norm(requested.brand) && norm(record.brand) && !brandEq) reasons.push("brand_differs");
    if (marketsDiffer) reasons.push("market_differs");
    return { status: reasons.length ? "AMBIGUOUS_MATCH" : "EXACT_MATCH", reasons, market };
  }

  if (!norm(record.name) || !norm(record.brand)) return { status: "INSUFFICIENT_IDENTITY_DATA", reasons: ["record_identity_incomplete"], market };
  if (!nameEq || !brandEq) return { status: "NO_MATCH", reasons: ["name_or_brand_differs"], market };
  if (vKnown && !vEq) return { status: "NO_MATCH", reasons: ["variant_differs"], market };
  if (!vKnown) reasons.push("variant_unknown");
  if (pKnown && !pEq) reasons.push("pack_differs");
  if (marketsDiffer) reasons.push("market_differs");
  return { status: reasons.length ? "AMBIGUOUS_MATCH" : "LIKELY_MATCH", reasons, market };
}
