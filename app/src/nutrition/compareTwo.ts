// Compare two products the user chose (A/B). Deterministic, engine-computed, same basis only:
// per 100 g with per 100 g, per 100 ml with per 100 ml — never across. One plain sentence per nutrient.
// A value missing on either side → "can't compare" for that nutrient (never 0). There is NO overall winner.
import { calculate } from "./engine";
import { formatNutrient, type DisplayUnit } from "./format";
import { checkSanity } from "./sanity";
import type { NutrientId, NutrientRecord, QtyUnit } from "@/types/nutrition";

export interface CompareSide {
  label: string;
  nutrients: NutrientRecord[];
  /** Exact category tags (OFF) or catalogue category; empty when unknown. */
  categories: string[];
  ingredients?: string | null;
  /** Allergen tags as given by the source (e.g. "en:milk"); null when the source gives none. */
  allergens?: string[] | null;
}

export const COMPARE_NUTRIENTS: NutrientId[] = ["energy", "total_sugars", "added_sugars", "sodium", "saturated_fat", "trans_fat", "protein", "fibre"];

export type Row =
  | { nutrientId: NutrientId; k: "both"; a: string; b: string; same: boolean }
  | { nutrientId: NutrientId; k: "missing"; missingOn: "a" | "b" | "both" };

export type CompareTwo =
  | { status: "ok"; unit: QtyUnit; rows: Row[]; category: "same" | "different" | "unknown"; suspicious: ("a" | "b")[]; allergens: { onlyA: string[]; onlyB: string[]; known: boolean } }
  | { status: "incompatible_basis"; aUnit: QtyUnit | null; bUnit: QtyUnit | null }
  | { status: "same_product" };

function dimension(rs: NutrientRecord[]): QtyUnit | null {
  const declared = rs.filter((r) => r.declaredValue !== null);
  if (declared.some((r) => r.basis === "per_100g")) return "g";
  if (declared.some((r) => r.basis === "per_100ml")) return "ml";
  return null;
}

/** Display amount of one nutrient per 100 of the unit, or null. Only records on that basis are used. */
function per100(rs: NutrientRecord[], id: NutrientId, unit: QtyUnit): string | null {
  const basis = unit === "g" ? "per_100g" : "per_100ml";
  for (const r of rs.filter((x) => x.nutrientId === id && x.basis === basis && x.declaredValue !== null)) {
    const c = calculate(r, { kind: "quantity", value: "100", unit });
    if (!c.blocked) return formatNutrient(c.value, c.unit as DisplayUnit);
  }
  return null;
}

const clean = (tags: string[] | null | undefined) => (tags ?? []).map((t) => t.replace(/^en:/, "")).filter(Boolean);

export function compareTwo(a: CompareSide, b: CompareSide, sameIdentity = false): CompareTwo {
  if (sameIdentity) return { status: "same_product" };
  const aUnit = dimension(a.nutrients);
  const bUnit = dimension(b.nutrients);
  if (!aUnit || !bUnit || aUnit !== bUnit) return { status: "incompatible_basis", aUnit, bUnit };
  const rows: Row[] = COMPARE_NUTRIENTS.flatMap((id): Row[] => {
    const x = per100(a.nutrients, id, aUnit);
    const y = per100(b.nutrients, id, aUnit);
    if (x === null && y === null) return a.nutrients.some((n) => n.nutrientId === id) || b.nutrients.some((n) => n.nutrientId === id) ? [{ nutrientId: id, k: "missing", missingOn: "both" }] : [];
    if (x === null || y === null) return [{ nutrientId: id, k: "missing", missingOn: x === null ? "a" : "b" }];
    return [{ nutrientId: id, k: "both", a: x, b: y, same: x === y }];
  });
  const ca = new Set(a.categories);
  const category = !a.categories.length || !b.categories.length ? "unknown" : b.categories.some((c) => ca.has(c)) ? "same" : "different";
  const suspicious = ([["a", a], ["b", b]] as const).filter(([, s]) => checkSanity(s.nutrients, s.ingredients).state === "suspicious").map(([k]) => k);
  const known = a.allergens != null && b.allergens != null;
  const A = new Set(clean(a.allergens));
  const B = new Set(clean(b.allergens));
  return {
    status: "ok",
    unit: aUnit,
    rows,
    category,
    suspicious,
    allergens: { known, onlyA: known ? [...A].filter((x) => !B.has(x)) : [], onlyB: known ? [...B].filter((x) => !A.has(x)) : [] },
  };
}
