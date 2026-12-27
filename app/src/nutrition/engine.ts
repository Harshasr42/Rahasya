// Deterministic calculation engine — doc 03 §5 (T-20), formula version F1.
// All maths in decimal.js; intermediates are never rounded.
import Decimal from "decimal.js";
import type { BlockReason, NutrientRecord, Portion, QtyUnit } from "@/types/nutrition";

export const FORMULA_VERSION = "F1";
export const KJ_PER_KCAL = new Decimal("4.184");

export type FormulaId =
  | "F1.serving.count"
  | "F1.serving.qty"
  | "F1.100g.qty"
  | "F1.100g.servings"
  | "F1.100ml.qty"
  | "F1.100ml.servings"
  | "F1.pack.whole"
  | "F1.pack.fraction"
  | "F1.pack.qty";

export interface CalcOk {
  blocked: false;
  value: Decimal;
  unit: NutrientRecord["declaredUnit"];
  formulaId: FormulaId;
  formulaVersion: typeof FORMULA_VERSION;
  /** Human-readable formula, e.g. "12 × 45 ÷ 30". */
  expression: string;
  inputs: Record<string, string>;
}
export interface CalcBlocked {
  blocked: true;
  reason: BlockReason;
  value: null;
}
export type CalcResult = CalcOk | CalcBlocked;

const block = (reason: BlockReason): CalcBlocked => ({ blocked: true, reason, value: null });

function dec(s: string | null | undefined): Decimal | null {
  if (s === null || s === undefined || s.trim() === "") return null;
  try {
    const d = new Decimal(s.trim());
    return d.isFinite() ? d : null;
  } catch {
    return null;
  }
}

const LABELLED: readonly NutrientRecord["source"][] = ["open_food_facts", "community", "web", "other_pack", "estimate"];
/** Only values in these states (or catalogue/manufacturer sources) may enter maths (doc 03 §4 E). */
export function isCalculable(r: NutrientRecord): BlockReason | null {
  if (r.declaredValue === null) return r.unavailableReason ?? "not_extracted";
  if (r.extractionState === "not_readable") return "not_readable";
  if (r.extractionState === "not_declared") return "not_declared";
  if (r.extractionState === "needs_review") return "needs_review";
  const trustedSource = r.source === "catalogue_double_transcription" || r.source === "manufacturer";
  const confirmed = r.extractionState === "user_confirmed" || r.extractionState === "corrected_by_user";
  // Values that are not the user's own are usable only as labelled external records.
  const external = r.extractionState === "external_record" && LABELLED.includes(r.source);
  // A photo value the user has not confirmed yet counts only when every label check passed (layer4-vision.ts).
  const decoded = r.extractionState === "awaiting_confirmation" && r.evidenceStatus === "live_decoded" && r.source === "package_photo";
  if (!confirmed && !trustedSource && !external && !decoded) return "not_confirmed";
  const v = dec(r.declaredValue);
  if (v === null || v.isNegative()) return "needs_review";
  if (r.basis === null) return "basis_unclear";
  return null;
}

type NormPortion =
  | { kind: "servings"; count: Decimal }
  | { kind: "quantity"; value: Decimal; unit: QtyUnit }
  | { kind: "pack"; fraction: Decimal };

/** Pieces convert only via declared or team-measured data — never assumed (doc 03 §5.1). */
function normalisePortion(r: NutrientRecord, p: Portion): NormPortion | BlockReason {
  if (p.kind === "servings") {
    const c = dec(p.count);
    return c === null || c.isNegative() ? "invalid_portion" : { kind: "servings", count: c };
  }
  if (p.kind === "quantity") {
    const q = dec(p.value);
    return q === null || q.isNegative() ? "invalid_portion" : { kind: "quantity", value: q, unit: p.unit };
  }
  if (p.kind === "pack") {
    const f = dec(p.fraction);
    return f === null || f.isNegative() ? "invalid_portion" : { kind: "pack", fraction: f };
  }
  const n = dec(p.count);
  if (n === null || n.isNegative()) return "invalid_portion";
  const pps = dec(r.piecesPerServing);
  if (pps !== null && pps.gt(0)) return { kind: "servings", count: n.div(pps) };
  const pw = r.pieceWeight ? dec(r.pieceWeight.value) : null;
  if (pw !== null && pw.gt(0)) return { kind: "quantity", value: n.times(pw), unit: "g" };
  return "piece_weight_unknown";
}

export function piecesAllowed(r: Pick<NutrientRecord, "piecesPerServing" | "pieceWeight">): boolean {
  const pps = dec(r.piecesPerServing);
  const pw = r.pieceWeight ? dec(r.pieceWeight.value) : null;
  return (pps !== null && pps.gt(0)) || (pw !== null && pw.gt(0));
}

const s = (d: Decimal) => d.toString();

/** Calculate the amount of one nutrient for one portion (doc 03 §5.2). */
export function calculate(r: NutrientRecord, portion: Portion): CalcResult {
  const notOk = isCalculable(r);
  if (notOk) return block(notOk);
  const v = new Decimal(r.declaredValue as string);
  const np = normalisePortion(r, portion);
  if (typeof np === "string") return block(np);

  const servingQty = dec(r.servingQty);
  const netQty = dec(r.netQty);
  const ok = (value: Decimal, formulaId: FormulaId, expression: string, inputs: Record<string, string>): CalcOk => ({
    blocked: false,
    value,
    unit: r.declaredUnit,
    formulaId,
    formulaVersion: FORMULA_VERSION,
    expression,
    inputs: { value: s(v), unit: r.declaredUnit ?? "", basis: r.basis as string, ...inputs },
  });

  switch (r.basis) {
    case "per_serving": {
      if (np.kind === "servings")
        return ok(v.times(np.count), "F1.serving.count", `${s(v)} × ${s(np.count)}`, { servings: s(np.count) });
      if (np.kind === "quantity") {
        if (servingQty === null || servingQty.lte(0) || r.servingUnit === null) return block("serving_size_unknown");
        if (np.unit !== r.servingUnit) return block("unit_mismatch");
        return ok(v.times(np.value).div(servingQty), "F1.serving.qty", `${s(v)} × ${s(np.value)} ÷ ${s(servingQty)}`, {
          portion: `${s(np.value)} ${np.unit}`,
          servingQty: `${s(servingQty)} ${r.servingUnit}`,
        });
      }
      return block("unit_mismatch");
    }
    case "per_100g":
    case "per_100ml": {
      const unit: QtyUnit = r.basis === "per_100g" ? "g" : "ml";
      const tag = r.basis === "per_100g" ? "100g" : "100ml";
      if (np.kind === "quantity") {
        if (np.unit !== unit) return block("unit_mismatch");
        return ok(v.times(np.value).div(100), `F1.${tag}.qty` as FormulaId, `${s(v)} × ${s(np.value)} ÷ 100`, {
          portion: `${s(np.value)} ${unit}`,
        });
      }
      if (np.kind === "servings") {
        if (servingQty === null || servingQty.lte(0) || r.servingUnit === null) return block("serving_size_unknown");
        if (r.servingUnit !== unit) return block("unit_mismatch");
        return ok(
          v.times(np.count).times(servingQty).div(100),
          `F1.${tag}.servings` as FormulaId,
          `${s(v)} × ${s(np.count)} × ${s(servingQty)} ÷ 100`,
          { servings: s(np.count), servingQty: `${s(servingQty)} ${unit}` },
        );
      }
      return block("unit_mismatch");
    }
    case "per_pack": {
      if (np.kind === "pack") {
        if (np.fraction.eq(1)) return ok(v, "F1.pack.whole", `${s(v)} × 1`, { fraction: "1" });
        if (netQty === null || netQty.lte(0) || r.netUnit === null) return block("pack_size_unknown");
        return ok(v.times(np.fraction), "F1.pack.fraction", `${s(v)} × ${s(np.fraction)}`, {
          fraction: s(np.fraction),
          netQty: `${s(netQty)} ${r.netUnit}`,
        });
      }
      let qty: Decimal;
      let unit: QtyUnit;
      if (np.kind === "quantity") {
        qty = np.value;
        unit = np.unit;
      } else {
        if (servingQty === null || servingQty.lte(0) || r.servingUnit === null) return block("serving_size_unknown");
        qty = np.count.times(servingQty);
        unit = r.servingUnit;
      }
      if (netQty === null || netQty.lte(0) || r.netUnit === null) return block("pack_size_unknown");
      if (unit !== r.netUnit) return block("unit_mismatch");
      return ok(v.times(qty).div(netQty), "F1.pack.qty", `${s(v)} × ${s(qty)} ÷ ${s(netQty)}`, {
        portion: `${s(qty)} ${unit}`,
        netQty: `${s(netQty)} ${r.netUnit}`,
      });
    }
    default:
      return block("basis_unclear");
  }
}

/** Energy unit conversion only — never recomputed from macros (doc 03 §5.3). */
export function convertEnergy(value: Decimal, from: "kcal" | "kJ"): { value: Decimal; unit: "kcal" | "kJ"; converted: true } {
  return from === "kcal"
    ? { value: value.times(KJ_PER_KCAL), unit: "kJ", converted: true }
    : { value: value.div(KJ_PER_KCAL), unit: "kcal", converted: true };
}

/** % of a user's own target, only with unit and time basis (doc 03 §5.6). */
export function percentOfTarget(
  amount: Decimal,
  amountUnit: string | null,
  target: { value: string; unit: string; timeBasis: "per_day"; type: string } | null,
): Decimal | null {
  if (!target || (target.type !== "user_target" && target.type !== "user_reported_professional_target")) return null;
  const tv = dec(target.value);
  if (tv === null || tv.lte(0) || amountUnit !== target.unit) return null;
  return amount.div(tv).times(100);
}
