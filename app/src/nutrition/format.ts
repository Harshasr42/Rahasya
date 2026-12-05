// Display rounding R1 — doc 03 §5.4. The single place where numbers are rounded for display.
import Decimal from "decimal.js";
import { t } from "@/lib/i18n";
import type { BlockReason, UnavailableReason } from "@/types/nutrition";

export type DisplayUnit = "g" | "mg" | "mcg" | "kcal" | "kJ" | "%";
const UNAVAILABLE: readonly string[] = ["not_declared", "not_readable", "not_extracted", "not_applicable"];

export function formatNutrient(
  value: Decimal | string | null,
  unit: DisplayUnit | null,
  reason: UnavailableReason | null = null,
): string {
  if (value === null) return t(`reason.${reason ?? "not_extracted"}`);
  const d = new Decimal(value);
  if (unit === "g") {
    if (d.isZero()) return "0 g";
    if (d.isPositive() && d.lt("0.05")) return "<0.1 g";
    return `${d.toDecimalPlaces(1, Decimal.ROUND_HALF_UP).toFixed(1)} g`;
  }
  const whole = d.toDecimalPlaces(0, Decimal.ROUND_HALF_UP).toFixed(0);
  return unit === "%" ? `${whole}%` : `${whole} ${unit ?? ""}`.trim();
}

/** Text for a calculation that could not run: missing values show only their reason, never 0. */
export function formatBlocked(reason: BlockReason): string {
  if (UNAVAILABLE.includes(reason)) return t(`reason.${reason}`);
  return t("reason.cantCalculate", { reason: t(`reason.${reason}`) });
}
