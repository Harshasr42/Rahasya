// Compare two products (A/B). Deterministic and engine-computed on one equal portion: grams with grams, millilitres
// with millilitres — never across. Unrelated or unclassifiable foods are not compared. A per-serving or per-pack value
// is used only when its quantity is known. A value missing on either side → "can't compare" (never 0). No winner.
import { amountAt, basisDimension } from "./alternatives";
import { assessComparability } from "./comparability";
import { formatNutrient, type DisplayUnit } from "./format";
import { resolveIdentity, type IdentityInput } from "./identity";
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
  /** What the product is, so the same item is never compared with itself. */
  identity?: IdentityInput;
}

export const COMPARE_NUTRIENTS: NutrientId[] = ["energy", "protein", "carbohydrate", "total_sugars", "added_sugars", "fibre", "total_fat", "saturated_fat", "trans_fat", "sodium"];

export interface Amount {
  unit: string;
  text: string;
  n: number;
}

export type Row =
  | { nutrientId: NutrientId; k: "both"; a: string; b: string; same: boolean }
  | { nutrientId: NutrientId; k: "missing"; missingOn: "a" | "b" | "both" };

export type CompareTwo =
  | {
      status: "ok";
      unit: QtyUnit;
      portion: string;
      rows: Row[];
      /** Each side on its own, so a table can show one value beside "Unavailable". `n` is for bar widths only. */
      amounts: Partial<Record<NutrientId, { a: Amount | null; b: Amount | null }>>;
      category: "same" | "similar";
      suspicious: ("a" | "b")[];
      allergens: { onlyA: string[]; onlyB: string[]; known: boolean };
    }
  | { status: "not_comparable"; reason: "different_food_group" | "preparation_differs" | "category_unknown" | "estimate" }
  | { status: "incompatible_basis"; aUnit: QtyUnit | null; bUnit: QtyUnit | null }
  | { status: "same_product" };

function dimension(rs: NutrientRecord[]): QtyUnit | null {
  const declared = rs.filter((r) => r.declaredValue !== null);
  if (declared.some((r) => r.basis === "per_100g")) return "g";
  if (declared.some((r) => r.basis === "per_100ml")) return "ml";
  // Only serving or pack values: their own quantity says which dimension they are in.
  return declared.map(basisDimension).find((d) => d !== null) ?? null;
}

/** One nutrient at the shared portion, or null. */
function amount(rs: NutrientRecord[], id: NutrientId, portion: { value: string; unit: QtyUnit }): Amount | null {
  const c = amountAt(rs, id, portion);
  return typeof c === "string" ? null : { text: formatNutrient(c.value, c.unit as DisplayUnit), n: c.value.toNumber(), unit: c.unit as string };
}

const clean = (tags: string[] | null | undefined) => (tags ?? []).map((t) => t.replace(/^en:/, "")).filter(Boolean);

export function compareTwo(a: CompareSide, b: CompareSide, sameIdentity = false, wanted?: { value: string; unit: QtyUnit } | null): CompareTwo {
  if (sameIdentity || (a.identity && b.identity && resolveIdentity(a.identity, b.identity).status === "EXACT_MATCH")) return { status: "same_product" };
  if ([a, b].some((s) => s.nutrients.some((n) => n.source === "estimate"))) return { status: "not_comparable", reason: "estimate" };
  const comparability = assessComparability(a.categories, b.categories, { original: a.label, candidate: b.label });
  if (comparability.status === "NOT_COMPARABLE") return { status: "not_comparable", reason: comparability.reason === "preparation_differs" ? "preparation_differs" : "different_food_group" };
  if (comparability.status === "INSUFFICIENT_CLASSIFICATION_DATA") return { status: "not_comparable", reason: "category_unknown" };
  const aUnit = dimension(a.nutrients);
  const bUnit = dimension(b.nutrients);
  if (!aUnit || !bUnit || aUnit !== bUnit) return { status: "incompatible_basis", aUnit, bUnit };
  const portion = wanted && wanted.unit === aUnit && Number(wanted.value) > 0 ? wanted : { value: "100", unit: aUnit };
  const amounts: Partial<Record<NutrientId, { a: Amount | null; b: Amount | null }>> = {};
  const rows: Row[] = COMPARE_NUTRIENTS.flatMap((id): Row[] => {
    if (!a.nutrients.some((n) => n.nutrientId === id) && !b.nutrients.some((n) => n.nutrientId === id)) return [];
    const x = amount(a.nutrients, id, portion);
    const y = amount(b.nutrients, id, portion);
    amounts[id] = { a: x, b: y };
    if (!x || !y) return [{ nutrientId: id, k: "missing", missingOn: !x && !y ? "both" : !x ? "a" : "b" }];
    return [{ nutrientId: id, k: "both", a: x.text, b: y.text, same: x.text === y.text }];
  });
  const suspicious = ([["a", a], ["b", b]] as const).filter(([, s]) => checkSanity(s.nutrients, s.ingredients).state === "suspicious").map(([k]) => k);
  const known = a.allergens != null && b.allergens != null;
  const A = new Set(clean(a.allergens));
  const B = new Set(clean(b.allergens));
  return {
    status: "ok",
    unit: aUnit,
    portion: portion.value,
    rows,
    amounts,
    category: comparability.status === "DIRECTLY_COMPARABLE" ? "same" : "similar",
    suspicious,
    allergens: { known, onlyA: known ? [...A].filter((x) => !B.has(x)) : [], onlyB: known ? [...B].filter((x) => !A.has(x)) : [] },
  };
}
