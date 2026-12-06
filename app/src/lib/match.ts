// Does the community-database record belong to the packet the user holds? Wraps the existing identity engine.
// `score` = share of identity fields that agree (barcode, name, brand, variant, pack, market) — a documented,
// deterministic match score. It is NOT a reliability or accuracy percentage for the source's values.
import { resolveIdentity, type IdentityInput } from "@/nutrition/identity";

export type MatchStatus = "EXACT_MATCH" | "LIKELY_MATCH" | "AMBIGUOUS_MATCH" | "NO_MATCH" | "NOT_FOUND" | "NOT_CHECKED";
export interface MatchInfo {
  ocr: { name: string | null; brand: string | null; variant: string | null } | null;
  db: { id: string; name: string | null; source: "open_food_facts" } | null;
  status: MatchStatus;
  score: number | null;
  reasons: string[];
}

const n = (s?: string | null) => (s ?? "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

export function matchProduct(ocr: IdentityInput | null, db: (IdentityInput & { id: string }) | null, looked: boolean): MatchInfo {
  const ocrView = ocr ? { name: ocr.name ?? null, brand: ocr.brand ?? null, variant: ocr.variant ?? null } : null;
  if (!looked) return { ocr: ocrView, db: null, status: "NOT_CHECKED", score: null, reasons: [] };
  if (!db) return { ocr: ocrView, db: null, status: "NOT_FOUND", score: null, reasons: [] };
  const dbView = { id: db.id, name: db.name ?? null, source: "open_food_facts" as const };
  if (!ocr) return { ocr: null, db: dbView, status: "NOT_CHECKED", score: null, reasons: ["no_scanned_identity"] };
  const r = resolveIdentity(ocr, db);
  const status: MatchStatus = r.status === "INSUFFICIENT_IDENTITY_DATA" ? "NOT_CHECKED" : r.status;
  // Fields both sides state; score = agreeing / stated.
  const pairs: [string | null | undefined, string | null | undefined][] = [
    [ocr.barcode, db.barcode], [ocr.name, db.name], [ocr.brand, db.brand], [ocr.variant, db.variant],
    [ocr.packQty && ocr.packUnit ? `${Number(ocr.packQty)}${ocr.packUnit}` : null, db.packQty && db.packUnit ? `${Number(db.packQty)}${db.packUnit}` : null],
  ];
  const both = pairs.filter(([a, b]) => n(a) && n(b));
  const agree = both.filter(([a, b]) => (a === pairs[0][0] ? String(a).replace(/^0+/, "") === String(b).replace(/^0+/, "") : n(a) === n(b)));
  return { ocr: ocrView, db: dbView, status, score: both.length ? Math.round((agree.length / both.length) * 100) / 100 : null, reasons: r.reasons };
}
