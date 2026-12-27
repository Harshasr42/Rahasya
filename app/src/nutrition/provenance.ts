// Provenance for every displayed value — doc 03 §7 (T-22), TC-PROV-01..03.
import Decimal from "decimal.js";
import type { DeclaredUnit, EvidenceStatus, ExtractionState, NutrientRecord, Portion, Source } from "@/types/nutrition";
import { calculate, convertEnergy, type CalcResult } from "./engine";
import { formatBlocked, formatNutrient, type DisplayUnit } from "./format";

export interface Provenance {
  source: Source;
  evidenceStatus: EvidenceStatus;
  extractionState: ExtractionState;
  productId: string;
  variantId: string;
  capturedAt: string;
  printed: { value: string | null; unit: DeclaredUnit | null; basis: NutrientRecord["basis"] };
  formulaId?: string;
  formulaVersion?: string;
  expression?: string;
  inputs?: Record<string, string>;
  unrounded?: string;
  unavailableReason?: string;
}

export interface DisplayedValue {
  nutrientId: NutrientRecord["nutrientId"];
  printedName: string;
  /** "printed" = as declared; "calculated" = engine output; "converted" = kcal↔kJ unit conversion. */
  kind: "printed" | "calculated" | "converted" | "unavailable";
  display: string;
  unrounded: Decimal | null;
  unit: DeclaredUnit | null;
  provenance: Provenance;
}

function baseProv(r: NutrientRecord): Provenance {
  return {
    source: r.source,
    evidenceStatus: r.evidenceStatus,
    extractionState: r.extractionState,
    productId: r.productId,
    variantId: r.variantId,
    capturedAt: r.capturedAt,
    printed: { value: r.declaredValue, unit: r.declaredUnit, basis: r.basis },
    unavailableReason: r.unavailableReason ?? undefined,
  };
}

/** The value as printed on the pack (Screen 1). */
export function printedValue(r: NutrientRecord): DisplayedValue {
  if (r.declaredValue === null)
    return {
      nutrientId: r.nutrientId,
      printedName: r.printedName,
      kind: "unavailable",
      display: formatNutrient(null, null, r.unavailableReason ?? "not_extracted"),
      unrounded: null,
      unit: null,
      provenance: baseProv(r),
    };
  const raw = r.declaredValue.trim();
  return {
    nutrientId: r.nutrientId,
    printedName: r.printedName,
    kind: "printed",
    display: `${raw} ${r.declaredUnit ?? ""}`.trim(),
    unrounded: new Decimal(raw),
    unit: r.declaredUnit,
    provenance: baseProv(r),
  };
}

/** The calculated amount for a portion (Screen 2), with formula, inputs and unrounded value. */
export function calculatedValue(r: NutrientRecord, portion: Portion): DisplayedValue & { calc: CalcResult } {
  const calc = calculate(r, portion);
  const prov = baseProv(r);
  if (calc.blocked)
    return {
      nutrientId: r.nutrientId,
      printedName: r.printedName,
      kind: "unavailable",
      display: formatBlocked(calc.reason),
      unrounded: null,
      unit: r.declaredUnit,
      provenance: { ...prov, unavailableReason: calc.reason },
      calc,
    };
  return {
    nutrientId: r.nutrientId,
    printedName: r.printedName,
    kind: "calculated",
    display: formatNutrient(calc.value, calc.unit as DisplayUnit),
    unrounded: calc.value,
    unit: calc.unit,
    provenance: {
      ...prov,
      formulaId: calc.formulaId,
      formulaVersion: calc.formulaVersion,
      expression: calc.expression,
      inputs: calc.inputs,
      unrounded: calc.value.toString(),
    },
    calc,
  };
}

/** The other energy unit, tagged "converted" (TC-CALC-16/17). */
export function convertedEnergy(dv: DisplayedValue): DisplayedValue | null {
  if (dv.nutrientId !== "energy" || dv.unrounded === null || (dv.unit !== "kcal" && dv.unit !== "kJ")) return null;
  const c = convertEnergy(dv.unrounded, dv.unit);
  return {
    ...dv,
    kind: "converted",
    display: formatNutrient(c.value, c.unit),
    unrounded: c.value,
    unit: c.unit,
    provenance: {
      ...dv.provenance,
      formulaId: "ENERGY.kcal_kJ",
      formulaVersion: "F1",
      expression: dv.unit === "kcal" ? `${dv.unrounded} × 4.184` : `${dv.unrounded} ÷ 4.184`,
      unrounded: c.value.toString(),
    },
  };
}

/** A user correction: keeps the original extracted value (TC-PROV-02). */
export function applyCorrection(
  r: NutrientRecord,
  next: { declaredValue: string | null; declaredUnit: DeclaredUnit | null; basis: NutrientRecord["basis"] },
): NutrientRecord {
  return {
    ...r,
    ...next,
    unavailableReason: next.declaredValue === null ? (r.unavailableReason ?? "not_declared") : null,
    source: r.source === "user_entry" ? "user_entry" : "user_correction",
    extractionState: "corrected_by_user",
    evidenceStatus: "user_confirmed_against_package",
    originalExtracted: r.originalExtracted ?? {
      declaredValue: r.declaredValue,
      declaredUnit: r.declaredUnit,
      basis: r.basis,
    },
  };
}

/** The user confirms a value as shown on the pack. */
export function confirmRecord(r: NutrientRecord): NutrientRecord {
  if (r.declaredValue === null || r.extractionState === "needs_review") return r;
  // An estimate, or another pack's value, is not on this packet: agreeing with it cannot make it a label value.
  if (r.source === "estimate" || r.source === "other_pack") return r;
  // An external record confirmed against the user's own packet keeps its source (open_food_facts).
  if (r.extractionState !== "awaiting_confirmation" && r.extractionState !== "external_record") return r;
  return { ...r, extractionState: "user_confirmed", evidenceStatus: "user_confirmed_against_package" };
}

/** Provenance completeness (doc 03 §7): every displayed value has the required fields. */
export function hasCompleteProvenance(dv: DisplayedValue): boolean {
  const p = dv.provenance;
  const base = Boolean(p.source && p.evidenceStatus && p.extractionState && p.productId && p.variantId && p.capturedAt);
  if (!base) return false;
  if (dv.kind === "unavailable") return Boolean(p.unavailableReason);
  if (dv.kind === "calculated" || dv.kind === "converted")
    return Boolean(p.formulaId && p.formulaVersion && p.unrounded !== undefined);
  return true;
}
