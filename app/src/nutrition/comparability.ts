// Are two products genuinely comparable? Decided from category tags (taxonomy evidence), never from an AI guess.
// Disjoint food groups → NOT_COMPARABLE; the same leaf category with no extra groups → DIRECTLY_COMPARABLE.
export type Comparability = "DIRECTLY_COMPARABLE" | "CONDITIONALLY_COMPARABLE" | "NOT_COMPARABLE" | "INSUFFICIENT_CLASSIFICATION_DATA";

/** Coarse food groups recognised from Open Food Facts category-tag words. */
const GROUPS: Record<string, RegExp> = {
  beverage: /(^|-)(beverages?|drinks?|juices?|sodas?|teas?|coffees?|waters?|smoothies?|milkshakes?|malted|beverage-preparations?)(-|$)/,
  cereal: /(^|-)(cereals?|oats?|muesli|granola|porridge|cornflakes)(-|$)/,
  bakery: /(^|-)(biscuits?|cookies?|cakes?|breads?|bakery|wafers?|rusks?)(-|$)/,
  snack: /(^|-)(snacks?|chips|crisps|namkeen|popcorn|bhujia|extruded)(-|$)/,
  dairy: /(^|-)(dairies|dairy|yogurts?|yoghurts?|cheeses?|curd|paneer|butter)(-|$)/,
  sauce: /(^|-)(sauces?|ketchup|condiments?|pickles?|spreads?|jams?)(-|$)/,
  oil: /(^|-)(oils?|ghee|margarines?)(-|$)/,
  confectionery: /(^|-)(chocolates?|confectioner(y|ies)|candies|sweets)(-|$)/,
  meal: /(^|-)(meals?|dhokla|noodles|soups?|pasta|ready-meals?)(-|$)/,
  bar: /(^|-)(bars?|protein-bars?|supplements?)(-|$)/,
};
const GENERIC = new Set(["foods", "food", "plant-based-foods-and-beverages", "plant-based-foods", "groceries"]);

const clean = (tags: string[]) => tags.map((t) => t.replace(/^en:/, "").trim().toLowerCase()).filter(Boolean);
export const groupsOf = (tags: string[]): Set<string> => new Set(Object.entries(GROUPS).filter(([, re]) => tags.some((t) => re.test(t))).map(([g]) => g));

// Preparation state: a dry mix and a ready-to-eat food are not the same amount of food gram for gram. Only stated
// evidence counts (category words, or the product's own name); everything else is "unknown" and decides nothing.
export type Preparation = "dry_mix" | "ready" | "unknown";
const DRY_TAG = /(^|-)(preparations?|mixes|mix|powders?|premix(es)?|concentrates?|to-be-rehydrated)(-|$)/;
const READY_TAG = /(^|-)(ready-to-(drink|eat)|ready-meals?)(-|$)/;
export function preparationOf(tags: string[], name?: string | null): Preparation {
  const t = clean(tags);
  const n = (name ?? "").toLowerCase();
  if (t.some((x) => READY_TAG.test(x)) || /\bready[ -]to[ -](drink|eat)\b/.test(n)) return "ready";
  if (t.some((x) => DRY_TAG.test(x)) || /\b(instant mix|premix|drink powder|powder mix|concentrate)\b/.test(n)) return "dry_mix";
  return "unknown";
}

export interface ComparabilityResult {
  status: Comparability;
  originalGroups: string[];
  candidateGroups: string[];
  sharedTags: string[];
  /** Machine-readable differences, e.g. "candidate_also_meal". */
  differences: string[];
  missing: string[];
  reason: "same_leaf" | "shared_group_different_leaf" | "disjoint_groups" | "no_tags" | "groups_unknown_shared_tags" | "groups_unknown_no_overlap" | "preparation_differs";
}

export function assessComparability(original: string[], candidate: string[], names: { original?: string | null; candidate?: string | null } = {}): ComparabilityResult {
  const a = clean(original);
  const b = clean(candidate);
  const base = { originalGroups: [] as string[], candidateGroups: [] as string[], sharedTags: [] as string[], differences: [] as string[], missing: [] as string[] };
  if (!a.length || !b.length) return { ...base, status: "INSUFFICIENT_CLASSIFICATION_DATA", missing: [!a.length ? "original_categories" : "", !b.length ? "candidate_categories" : ""].filter(Boolean), reason: "no_tags" };
  const ga = groupsOf(a);
  const gb = groupsOf(b);
  const prep = new Set([preparationOf(a, names.original), preparationOf(b, names.candidate)]);
  if (prep.has("dry_mix") && prep.has("ready")) return { ...base, originalGroups: [...ga], candidateGroups: [...gb], status: "NOT_COMPARABLE", reason: "preparation_differs", differences: ["preparation_differs"] };
  const shared = a.filter((t) => b.includes(t) && !GENERIC.has(t));
  const leafA = a[a.length - 1];
  const leafB = b[b.length - 1];
  const sameLeaf = b.includes(leafA) || a.includes(leafB);
  const out = { ...base, originalGroups: [...ga], candidateGroups: [...gb], sharedTags: shared };
  if (!ga.size || !gb.size) {
    if (shared.length && sameLeaf) return { ...out, status: "DIRECTLY_COMPARABLE", reason: "same_leaf" };
    if (shared.length) return { ...out, status: "CONDITIONALLY_COMPARABLE", reason: "groups_unknown_shared_tags", differences: ["different_leaf_category"] };
    return { ...out, status: "INSUFFICIENT_CLASSIFICATION_DATA", reason: "groups_unknown_no_overlap", missing: ["food_group"] };
  }
  if (![...ga].some((g) => gb.has(g))) return { ...out, status: "NOT_COMPARABLE", reason: "disjoint_groups", differences: ["different_food_group"] };
  const extra = [...gb].filter((g) => !ga.has(g)).map((g) => `candidate_also_${g}`).concat([...ga].filter((g) => !gb.has(g)).map((g) => `original_also_${g}`));
  if (sameLeaf && !extra.length) return { ...out, status: "DIRECTLY_COMPARABLE", reason: "same_leaf" };
  return { ...out, status: "CONDITIONALLY_COMPARABLE", reason: "shared_group_different_leaf", differences: [...(sameLeaf ? [] : ["different_leaf_category"]), ...extra] };
}
