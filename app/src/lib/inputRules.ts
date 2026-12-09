// What a user may type, applied on every keystroke so unrelated input never gets in, plus the plausibility limits a
// nutrition value must respect. Pure.
import type { Basis, DeclaredUnit } from "@/types/nutrition";

/** Digits and at most one decimal point, with limited whole and decimal digits ("12..5x" → "12.5"). */
export function decimalInput(v: string, intDigits = 5, decDigits = 2): string {
  const s = v.replace(/,/g, ".").replace(/[^\d.]/g, "");
  const dot = s.indexOf(".");
  if (dot < 0) return s.slice(0, intDigits);
  return `${s.slice(0, dot).slice(0, intDigits)}.${s.slice(dot + 1).replace(/\./g, "").slice(0, decDigits)}`;
}

/** Digits only. */
export const digitsInput = (v: string, max: number): string => v.replace(/\D/g, "").slice(0, max);

/** A name: letters in any script, digits, spaces and the punctuation names use. No leading or doubled spaces. */
export const nameInput = (v: string, max: number): string =>
  v
    .replace(/[^\p{L}\p{M}\p{N} .,'’&()\-/+%]/gu, "")
    .replace(/^\s+/, "")
    .replace(/\s{2,}/g, " ")
    .slice(0, max);

// Physical ceilings: 100 g of food can hold at most 100 g of anything and about 900 kcal (pure fat).
const PER_100: Record<DeclaredUnit, number> = { g: 100, mg: 100_000, mcg: 100_000_000, kcal: 900, kJ: 3_770 };
// A serving or pack is rarely above a kilogram of food.
const PER_PORTION: Record<DeclaredUnit, number> = { g: 1_000, mg: 1_000_000, mcg: 1_000_000_000, kcal: 9_000, kJ: 37_700 };

/** True when a declared value cannot be right for its unit and basis (a typo such as 450 g sugar per 100 g). */
export function implausible(value: string, unit: DeclaredUnit, basis: Basis | null): boolean {
  const n = Number(value);
  if (!Number.isFinite(n) || n < 0) return true;
  const per100 = basis === "per_100g" || basis === "per_100ml" || basis === null;
  return n > (per100 ? PER_100 : PER_PORTION)[unit];
}
