// Field-level nutrition validation + an overall status. Builds on the existing unit whitelist and SANITY_V1; it flags,
// it never edits a value. Missing is never zero; a declared 0 is a real zero.
import Decimal from "decimal.js";
import { EVIDENCE_RANK, type EvidenceStatus, type NutrientId, type NutrientRecord } from "@/types/nutrition";
import { checkSanity } from "./sanity";
import { UNIT_WHITELIST } from "./validate";
import type { IdentityStatus } from "./identity";

export type FieldStatus = "VALID" | "ZERO_DECLARED" | "NOT_DECLARED" | "MISSING" | "SUSPICIOUS" | "INVALID";
export type ValidationStatus = "VERIFIED" | "PARTIALLY_VERIFIED" | "UNVERIFIED" | "CONFLICTING_DATA" | "INSUFFICIENT_DATA" | "IDENTITY_MISMATCH";

export interface FieldResult {
  nutrientId: NutrientId;
  status: FieldStatus;
  value: string | null;
  unit: string | null;
  basis: string | null;
  source: string;
  reason?: string;
}

/** Nutrients whose presence decides whether a product can be evaluated at all. */
export const CORE_NUTRIENTS: readonly NutrientId[] = ["energy", "total_sugars", "sodium", "saturated_fat"];

export function validateFields(nutrients: NutrientRecord[], ingredients?: string | null): FieldResult[] {
  const flagged = new Set(checkSanity(nutrients, ingredients).findings.flatMap((f) => f.nutrients));
  const seen = new Set<NutrientId>();
  const out: FieldResult[] = [];
  for (const r of nutrients) {
    if (seen.has(r.nutrientId)) continue;
    seen.add(r.nutrientId);
    const base = { nutrientId: r.nutrientId, value: r.declaredValue, unit: r.declaredUnit, basis: r.basis, source: r.source };
    if (r.declaredValue === null) {
      out.push({ ...base, status: r.unavailableReason === "not_declared" ? "NOT_DECLARED" : "MISSING", reason: r.unavailableReason ?? undefined });
      continue;
    }
    let d: Decimal;
    try {
      d = new Decimal(r.declaredValue);
    } catch {
      out.push({ ...base, status: "INVALID", reason: "not_numeric" });
      continue;
    }
    if (d.isNegative()) out.push({ ...base, status: "INVALID", reason: "negative" });
    else if (!r.declaredUnit || !UNIT_WHITELIST[r.nutrientId].includes(r.declaredUnit)) out.push({ ...base, status: "INVALID", reason: "unit" });
    else if (r.basis === null) out.push({ ...base, status: "INVALID", reason: "basis_unclear" });
    else if (flagged.has(r.nutrientId)) out.push({ ...base, status: "SUSPICIOUS", reason: "sanity" });
    else out.push({ ...base, status: d.isZero() ? "ZERO_DECLARED" : "VALID" });
  }
  return out;
}

export interface ValidationInput {
  nutrients: NutrientRecord[];
  ingredients?: string | null;
  conflicts?: string[];
  identity?: IdentityStatus;
  evidence?: EvidenceStatus;
}
export interface ValidationResult {
  status: ValidationStatus;
  fields: FieldResult[];
  reasons: string[];
}

const usable = (f: FieldResult) => f.status === "VALID" || f.status === "ZERO_DECLARED";

export function validateProduct(p: ValidationInput): ValidationResult {
  const fields = validateFields(p.nutrients, p.ingredients);
  const reasons: string[] = [];
  if (p.identity === "NO_MATCH") return { status: "IDENTITY_MISMATCH", fields, reasons: ["identity_no_match"] };
  if (p.conflicts?.length) return { status: "CONFLICTING_DATA", fields, reasons: ["source_conflict"] };
  const core = CORE_NUTRIENTS.map((id) => fields.find((f) => f.nutrientId === id));
  const coreOk = core.filter((f) => f && usable(f)).length;
  if (fields.some((f) => CORE_NUTRIENTS.includes(f.nutrientId) && (f.status === "SUSPICIOUS" || f.status === "INVALID"))) reasons.push("core_field_flagged");
  if (checkSanity(p.nutrients, p.ingredients).state === "suspicious") reasons.push("sanity_suspicious");
  if (reasons.length) return { status: "UNVERIFIED", fields, reasons };
  if (p.identity === "AMBIGUOUS_MATCH" || p.identity === "INSUFFICIENT_IDENTITY_DATA") return { status: "UNVERIFIED", fields, reasons: ["identity_uncertain"] };
  if (coreOk === 0) return { status: "INSUFFICIENT_DATA", fields, reasons: ["no_usable_core_nutrients"] };
  const rank = p.evidence ? EVIDENCE_RANK[p.evidence] : 0;
  // VERIFIED needs every core field and curated evidence; community / photo-only data is at most partially verified.
  return { status: coreOk === CORE_NUTRIENTS.length && rank >= EVIDENCE_RANK.double_transcribed ? "VERIFIED" : "PARTIALLY_VERIFIED", fields, reasons };
}

/** What each operation requires: showing never blocks; recommending needs at least PARTIALLY_VERIFIED. */
export function meetsLevel(status: ValidationStatus, op: "display" | "compare" | "recommend"): boolean {
  if (op === "display") return status !== "IDENTITY_MISMATCH";
  return status === "VERIFIED" || status === "PARTIALLY_VERIFIED";
}
