// Portion options and conversions — doc 02 §3, doc 03 §5.1. Units only where the pack supports them.
import Decimal from "decimal.js";
import type { NutrientRecord, Portion, QtyUnit } from "@/types/nutrition";
import { piecesAllowed } from "./engine";

export type PortionKind = Portion["kind"];

/** Which portion kinds this product supports (TC-FL-02: pieces only when declared or measured by team). */
export function portionKinds(records: NutrientRecord[]): { kind: PortionKind; unit?: QtyUnit }[] {
  const out: { kind: PortionKind; unit?: QtyUnit }[] = [];
  const any = records.find((r) => r.declaredValue !== null) ?? records[0];
  if (!any) return out;
  const bases = new Set(records.filter((r) => r.declaredValue !== null).map((r) => r.basis));
  if (records.some((r) => piecesAllowed(r))) out.push({ kind: "pieces" });
  if (any.servingQty || bases.has("per_serving")) out.push({ kind: "servings" });
  const unit: QtyUnit | null = bases.has("per_100ml") ? "ml" : bases.has("per_100g") ? "g" : any.servingUnit ?? any.netUnit ?? null;
  if (unit) out.push({ kind: "quantity", unit });
  if (bases.has("per_pack")) out.push({ kind: "pack" });
  return out;
}

export function defaultPortion(records: NutrientRecord[], index = 0): Portion {
  const kinds = portionKinds(records);
  const presets = ["1", "0.5", "1.5", "1", "2"];
  const k = kinds.find((x) => x.kind === "servings") ?? kinds.find((x) => x.kind === "quantity") ?? kinds[0];
  if (!k) return { kind: "servings", count: "1" };
  if (k.kind === "servings") return { kind: "servings", count: presets[index % presets.length] };
  if (k.kind === "quantity") return { kind: "quantity", value: String(30 * Number(presets[index % presets.length])), unit: k.unit ?? "g" };
  if (k.kind === "pack") return { kind: "pack", fraction: "1" };
  return { kind: "pieces", count: "1" };
}

/** Step a portion up or down (never below zero). */
export function stepPortion(p: Portion, dir: 1 | -1): Portion {
  const bump = (v: string, step: string) => Decimal.max(0, new Decimal(v).plus(new Decimal(step).times(dir))).toString();
  switch (p.kind) {
    case "servings":
      return { ...p, count: bump(p.count, "0.5") };
    case "quantity":
      return { ...p, value: bump(p.value, "5") };
    case "pieces":
      return { ...p, count: bump(p.count, "1") };
    case "pack":
      return { ...p, fraction: bump(p.fraction, "0.25") };
  }
}

/** The physical amount of a portion, for comparable-portion alternatives (doc 04 §3 step 5). Null when unknown. */
export function portionToQuantity(p: Portion, r: Pick<NutrientRecord, "servingQty" | "servingUnit" | "netQty" | "netUnit" | "piecesPerServing" | "pieceWeight">): { value: string; unit: QtyUnit } | null {
  switch (p.kind) {
    case "quantity":
      return { value: p.value, unit: p.unit };
    case "servings":
      return r.servingQty && r.servingUnit ? { value: new Decimal(p.count).times(r.servingQty).toString(), unit: r.servingUnit } : null;
    case "pieces":
      if (r.pieceWeight) return { value: new Decimal(p.count).times(r.pieceWeight.value).toString(), unit: "g" };
      if (r.piecesPerServing && r.servingQty && r.servingUnit)
        return { value: new Decimal(p.count).div(r.piecesPerServing).times(r.servingQty).toString(), unit: r.servingUnit };
      return null;
    case "pack":
      return r.netQty && r.netUnit ? { value: new Decimal(p.fraction).times(r.netQty).toString(), unit: r.netUnit } : null;
  }
}

export interface PortionChip {
  id: "serving" | "pack" | "half_pack" | "piece" | "custom";
  portion: Portion;
  /** Physical amount, when known, for display next to the chip ("150 g"). */
  amount: { value: string; unit: QtyUnit } | null;
  /** True when the chip is a rough share of the pack rather than a declared quantity. */
  estimate: boolean;
}

/**
 * Portion chips derived ONLY from the label (master prompt §5): declared serving, whole/half pack (net quantity known),
 * one piece (pieces declared or team-measured), and a custom amount in the label's own unit. Nothing is assumed.
 */
export function portionChips(records: NutrientRecord[]): PortionChip[] {
  const usable = records.filter((r) => r.declaredValue !== null);
  const ref = usable[0] ?? records[0];
  if (!ref) return [];
  const chips: PortionChip[] = [];
  const bases = new Set(usable.map((r) => r.basis));
  const dim: QtyUnit | null = bases.has("per_100ml") ? "ml" : bases.has("per_100g") ? "g" : ref.servingUnit ?? ref.netUnit ?? null;

  if (ref.servingQty && ref.servingUnit && new Decimal(ref.servingQty).gt(0))
    chips.push({ id: "serving", portion: { kind: "servings", count: "1" }, amount: { value: ref.servingQty, unit: ref.servingUnit }, estimate: false });
  else if (bases.has("per_serving")) chips.push({ id: "serving", portion: { kind: "servings", count: "1" }, amount: null, estimate: false });

  const net = ref.netQty && ref.netUnit && new Decimal(ref.netQty).gt(0) ? { value: ref.netQty, unit: ref.netUnit } : null;
  if (bases.has("per_pack")) chips.push({ id: "pack", portion: { kind: "pack", fraction: "1" }, amount: net, estimate: false });
  else if (net && net.unit === dim) {
    chips.push({ id: "pack", portion: { kind: "quantity", value: net.value, unit: net.unit }, amount: net, estimate: false });
    const half = new Decimal(net.value).div(2).toString();
    chips.push({ id: "half_pack", portion: { kind: "quantity", value: half, unit: net.unit }, amount: { value: half, unit: net.unit }, estimate: true });
  }

  if (records.some((r) => piecesAllowed(r))) chips.push({ id: "piece", portion: { kind: "pieces", count: "1" }, amount: portionToQuantity({ kind: "pieces", count: "1" }, ref), estimate: false });
  if (dim) chips.push({ id: "custom", portion: { kind: "quantity", value: ref.servingUnit === dim && ref.servingQty ? ref.servingQty : "100", unit: dim }, amount: null, estimate: false });
  return chips;
}

/** The amount that the 0.5×/1×/1.5×/2× presets scale: the declared serving, else the label's 100 g/ml base, else the pack. */
export function presetBase(records: NutrientRecord[]): { qty: string; unit: QtyUnit } | null {
  const usable = records.filter((r) => r.declaredValue !== null);
  const ref = usable[0] ?? records[0];
  if (!ref) return null;
  if (ref.servingQty && ref.servingUnit && new Decimal(ref.servingQty).gt(0)) return { qty: ref.servingQty, unit: ref.servingUnit };
  const bases = new Set(usable.map((r) => r.basis));
  if (bases.has("per_100g")) return { qty: "100", unit: "g" };
  if (bases.has("per_100ml")) return { qty: "100", unit: "ml" };
  if (ref.netQty && ref.netUnit && new Decimal(ref.netQty).gt(0)) return { qty: ref.netQty, unit: ref.netUnit };
  return null;
}

/** Default chip: the declared serving when unambiguous, otherwise the first available chip. */
export const defaultChip = (chips: PortionChip[]): PortionChip | null => chips.find((c) => c.id === "serving" && c.amount) ?? chips[0] ?? null;
