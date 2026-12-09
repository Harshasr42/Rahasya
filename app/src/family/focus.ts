// Which nutrient a member's cards follow, and how the cards print amounts. Shared by Home, Family Lens, the member
// profile and Tracking so the same person reads the same everywhere. Display only: no thresholds live here.
import Decimal from "decimal.js";
import { NOTE_SUGGESTS, resolveReference } from "@/nutrition/references";
import { TRACKED, type Member, type TrackedNutrient } from "./model";

export function focusOf(m: Member): TrackedNutrient {
  const note = m.healthNotes[0];
  // A sugar focus follows whichever sugar the person actually set a limit for; the two never stand in for each other.
  if (note === "watching_sugar" && resolveReference(m, "total_sugars")) return "total_sugars";
  const suggested = note ? NOTE_SUGGESTS[note]?.[0]?.nutrientId : undefined;
  if (suggested) return suggested;
  return TRACKED.find((id) => id !== "energy" && resolveReference(m, id)) ?? "sodium";
}

/** Canonical grams → "14 g", "1,180 mg" (sodium), "514 kcal". One decimal at most. */
export function amountText(id: TrackedNutrient, value: string): string {
  const mg = id === "sodium";
  const n = new Decimal(value).mul(mg ? 1000 : 1).toDecimalPlaces(mg || id === "energy" ? 0 : 1, Decimal.ROUND_HALF_UP).toNumber();
  return `${n.toLocaleString("en-IN", { maximumFractionDigits: 1 })} ${id === "energy" ? "kcal" : mg ? "mg" : "g"}`;
}

/** A day's amount: the total, "at least x" when some items lack the value, or "—". Never a made-up 0. */
export function totalParts(total: { value: string | null; knownPart: string | null; entries: number }): { value: string | null; partial: boolean } {
  if (total.value !== null) return { value: total.value, partial: false };
  return { value: total.knownPart, partial: total.knownPart !== null };
}
