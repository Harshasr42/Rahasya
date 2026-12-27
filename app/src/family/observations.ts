// Plain observations for one member over the last 7 days. Deterministic, built only from counts — no advice, no
// judgement of foods. Each observation is a message key plus the numbers it prints.
import { alertText } from "@/nutrition/extraction";
import Decimal from "decimal.js";
import type { CatalogueProduct } from "@/types/catalogue";
import { basisDimension, findAlternatives, GOAL_DIRECTION, isGoal, type Goal } from "@/nutrition/alternatives";
import { familyStatus } from "@/nutrition/familyStatus";
import { resolveReference } from "@/nutrition/references";
import { checkSanity } from "@/nutrition/sanity";
import { focusOf } from "./focus";
import { memberFit, type FitReason } from "./productFit";
import { TRACKED, type LogEntry, type LoggedAmount, type Member, type TrackedNutrient } from "./model";
import { dayTotals, entriesOn } from "./totals";

export interface Observation {
  key: string;
  vars: Record<string, string | number>;
}

export interface DayCell {
  day: string;
  status: ReturnType<typeof familyStatus>["status"];
}

/** Per tracked nutrient that has a reference: the status of each of the given days. */
export function weekStrip(m: Member, entries: LogEntry[], days: string[]) {
  return TRACKED.flatMap((id) => {
    const ref = resolveReference(m, id);
    if (!ref) return [];
    return [{ nutrientId: id, cells: days.map((day) => ({ day, status: familyStatus(dayTotals(entries, m.id, day)[id], ref).status })) }];
  });
}

export function observations(m: Member, entries: LogEntry[], days: string[]): Observation[] {
  const out: Observation[] = [];
  const logged = days.filter((d) => entries.some((e) => !e.deletedAt && e.memberId === m.id && e.day === d)).length;
  if (logged === 0) return [{ key: "fam.obs.nothing", vars: {} }];
  out.push({ key: "fam.obs.logged", vars: { n: logged, total: days.length } });
  for (const row of weekStrip(m, entries, days)) {
    const over = row.cells.filter((c) => c.status === "over").length;
    const incomplete = row.cells.filter((c) => c.status === "incomplete").length;
    if (over) out.push({ key: "fam.obs.over", vars: { nutrient: row.nutrientId, n: over } });
    if (incomplete) out.push({ key: "fam.obs.incomplete", vars: { nutrient: row.nutrientId, n: incomplete } });
  }
  const noRef = TRACKED.filter((id) => !resolveReference(m, id) && (id === "sodium" || id === "added_sugars"));
  if (noRef.length) out.push({ key: "fam.obs.noRef", vars: { list: noRef.join(",") } });
  return out;
}

// ---- F4: the weekly picture for the Family tab ----

export interface Contributor {
  productRef: string;
  label: string;
  /** Sum of the declared amounts over the week, canonical unit (decimal string). */
  amount: string;
  times: number;
}
export interface Swap {
  from: string;
  product: CatalogueProduct;
  nutrientId: Goal;
  /** Per 100 g / 100 ml, as displayed by the engine. */
  original: string;
  alternative: string;
  basis: "g" | "ml";
}
export interface WeekInsight {
  /** The nutrient the week is about: most days over the member's own limit, else their focus. */
  nutrientId: TrackedNutrient;
  hasRef: boolean;
  overDays: number;
  loggedDays: number;
  /** Top 3 products by declared amount of that nutrient. Entries that do not declare it are never counted as 0. */
  contributors: Contributor[];
  /** Logged products whose stored label data contradicts itself (SANITY checks), one per product. */
  checkPacket: { productRef: string; label: string }[];
  swap: Swap | null;
}

const SWAP_BLOCKERS: readonly FitReason["kind"][] = ["allergen", "diet", "diet_may_contain", "no_ingredients", "not_this_label", "label_inconsistent", "child"];
const NO_AMOUNTS = Object.fromEntries(TRACKED.map((id) => [id, { value: null, formula: null }])) as Record<TrackedNutrient, LoggedAmount>;

/** The catalogue product a log entry came from: "cat:<id>", or "off:<barcode>" when the catalogue has that barcode. */
function catalogueMatch(productRef: string, catalogue: CatalogueProduct[]): CatalogueProduct | null {
  const i = productRef.indexOf(":");
  const kind = productRef.slice(0, i);
  const key = productRef.slice(i + 1);
  if (i < 1 || !key) return null;
  return catalogue.find((p) => (kind === "cat" ? p.id === key : kind === "off" ? p.barcode === key : false)) ?? null;
}

/**
 * One swap for the top contributor, only through findAlternatives (same category, verified better at the same 100 g /
 * 100 ml, eligible class). The swap must not raise an allergen, diet, child or label flag for this member.
 */
export function oneSwap(m: Member, top: Contributor | undefined, nutrientId: TrackedNutrient, catalogue: CatalogueProduct[]): Swap | null {
  if (!top || !isGoal(nutrientId) || GOAL_DIRECTION[nutrientId] !== "lower") return null;
  const own = catalogueMatch(top.productRef, catalogue);
  if (!own) return null;
  const row = own.nutrients.find((n) => n.nutrientId === nutrientId && n.declaredValue !== null);
  const dim = row ? basisDimension(row) : null;
  if (dim !== "g" && dim !== "ml") return null;
  const r = findAlternatives({
    original: { id: own.id, name: own.name, brand: own.brand, variant: own.variant, category: own.category, barcode: own.barcode, nutrients: own.nutrients, isSample: own.isSample, categoryTags: own.categoryTags, countriesTags: own.countriesTags },
    catalogue,
    goal: nutrientId,
    portion: { value: "100", unit: dim },
    allergenRestriction: m.allergens[0] ?? null,
  });
  if (r.status !== "ok") return null;
  for (const c of r.candidates) {
    if (!c.assessment.eligible) continue;
    const fit = memberFit({ ingredients: alertText({ ingredients: c.product.ingredients, allergenStatement: c.product.allergensDeclared, mayContainStatement: null }), sanity: null, amounts: NO_AMOUNTS }, m);
    if (fit.reasons.some((x) => SWAP_BLOCKERS.includes(x.kind))) continue;
    return { from: top.label, product: c.product, nutrientId, original: c.goal.original.display, alternative: c.goal.alternative.display, basis: dim };
  }
  return null;
}

export function weekInsight(m: Member, entries: LogEntry[], days: string[], catalogue: CatalogueProduct[] = []): WeekInsight | null {
  const mine = days.flatMap((d) => entriesOn(entries, m.id, d));
  if (!mine.length) return null;
  const strip = weekStrip(m, entries, days);
  const overOf = (id: TrackedNutrient) => strip.find((r) => r.nutrientId === id)?.cells.filter((c) => c.status === "over").length ?? 0;
  const worst = [...TRACKED].filter((id) => overOf(id) > 0).sort((a, b) => overOf(b) - overOf(a))[0];
  const nutrientId = worst ?? focusOf(m);

  const by = new Map<string, Contributor>();
  for (const e of mine) {
    const v = e.amounts[nutrientId]?.value;
    if (v === null || v === undefined) continue;
    const c = by.get(e.productRef) ?? { productRef: e.productRef, label: e.productLabel, amount: "0", times: 0 };
    by.set(e.productRef, { ...c, amount: new Decimal(c.amount).plus(v).toString(), times: c.times + 1 });
  }
  const contributors = [...by.values()].filter((c) => new Decimal(c.amount).gt(0)).sort((a, b) => new Decimal(b.amount).cmp(a.amount) || a.label.localeCompare(b.label)).slice(0, 3);

  const checkPacket = new Map<string, string>();
  for (const e of mine) if (!checkPacket.has(e.productRef) && e.records.length && checkSanity(e.records).state === "suspicious") checkPacket.set(e.productRef, e.productLabel);

  return {
    nutrientId,
    hasRef: !!resolveReference(m, nutrientId),
    overDays: overOf(nutrientId),
    loggedDays: new Set(mine.map((e) => e.day)).size,
    contributors,
    checkPacket: [...checkPacket].map(([productRef, label]) => ({ productRef, label })),
    swap: worst ? oneSwap(m, contributors[0], nutrientId, catalogue) : null,
  };
}
