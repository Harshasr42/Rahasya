// AI bill insights — validation (FINAL-BUILD-PLAN §7), in this order:
//   1. Zod schema   2. every fact_id exists   3. the kind matches what the cited facts show (deterministic)
//   4. number guard: every number in the text appears in a cited fact   5. no item named beyond the cited facts
// Unsupported insights are dropped. If fewer than 2 survive, the whole summary is the deterministic template, and the
// UI says so. The AI never does arithmetic: totals and rankings come from billFacts.
import Decimal from "decimal.js";
import { z } from "zod";
import type { BillFact, FactNutrient } from "./billFacts";

export const INSIGHT_KINDS = ["top_sugar_source", "top_sodium_source", "top_saturated_fat_source", "basket_total", "missing_data", "suspicious_record"] as const;
export type InsightKind = (typeof INSIGHT_KINDS)[number];

export const InsightZ = z.object({
  kind: z.enum(INSIGHT_KINDS),
  text_en: z.string().min(5).max(240),
  text_kn: z.string().max(400).nullable(),
  fact_ids: z.array(z.string().regex(/^f\d{1,3}$/)).min(1).max(4),
});
export const InsightsOutputZ = z.object({ insights: z.array(InsightZ).max(8) });
export type Insight = z.infer<typeof InsightZ>;

export type DropReason = "schema" | "unknown_fact" | "kind_mismatch" | "invented_number" | "unsupported_name";
export interface BillSummary {
  source: "ai" | "template";
  /** Why the template was used, when it was. */
  templateReason: "ai_unavailable" | "too_few_valid" | null;
  insights: Insight[];
  dropped: { kind: string; reason: DropReason }[];
}

const TOP: Partial<Record<InsightKind, FactNutrient>> = { top_sugar_source: "total_sugars", top_sodium_source: "sodium", top_saturated_fat_source: "saturated_fat" };
const KN_DIGITS = "೦೧೨೩೪೫೬೭೮೯";
const toAscii = (s: string) => s.replace(/[೦-೯]/g, (d) => String(KN_DIGITS.indexOf(d)));
const numbersIn = (s: string) => (toAscii(s).match(/\d+(?:\.\d+)?/g) ?? []).map((x) => new Decimal(x).toString());

function factNumbers(f: BillFact): string[] {
  switch (f.kind) {
    case "item_amount":
      return [...numbersIn(f.display), String(f.qty), ...numbersIn(f.item)];
    case "basket_total":
      return [...numbersIn(f.display), String(f.knownItems), String(f.missingItems)];
    default:
      return numbersIn(f.item);
  }
}

/** The kind is true for the cited facts (checked against ALL facts, so "top" really is the highest). */
function kindHolds(kind: InsightKind, cited: BillFact[], all: BillFact[]): boolean {
  const nutrient = TOP[kind];
  if (nutrient) {
    const items = all.filter((f): f is Extract<BillFact, { kind: "item_amount" }> => f.kind === "item_amount" && f.nutrientId === nutrient);
    if (!items.length) return false;
    const max = items.reduce((m, f) => Decimal.max(m, new Decimal(f.value)), new Decimal(-1));
    const citedItems = cited.filter((f): f is Extract<BillFact, { kind: "item_amount" }> => f.kind === "item_amount" && f.nutrientId === nutrient);
    return citedItems.length > 0 && citedItems.every((f) => new Decimal(f.value).eq(max));
  }
  if (kind === "basket_total") return cited.some((f) => f.kind === "basket_total");
  if (kind === "missing_data") return cited.some((f) => f.kind === "missing");
  if (kind === "suspicious_record") return cited.some((f) => f.kind === "suspicious");
  return false;
}

const itemOf = (f: BillFact) => ("item" in f ? f.item : null);

export function validateInsights(raw: unknown, facts: BillFact[]): BillSummary {
  const dropped: BillSummary["dropped"] = [];
  const parsed = InsightsOutputZ.safeParse(raw);
  if (!parsed.success) return { ...templateSummary(facts, "too_few_valid"), dropped: [{ kind: "*", reason: "schema" }] };
  const byId = new Map(facts.map((f) => [f.id, f]));
  const allItems = [...new Set(facts.map(itemOf).filter((x): x is string => !!x && x.trim().length >= 3))];
  const kept: Insight[] = [];
  for (const ins of parsed.data.insights) {
    const cited = ins.fact_ids.map((id) => byId.get(id));
    if (cited.some((f) => !f)) {
      dropped.push({ kind: ins.kind, reason: "unknown_fact" });
      continue;
    }
    const cf = cited as BillFact[];
    if (!kindHolds(ins.kind, cf, facts)) {
      dropped.push({ kind: ins.kind, reason: "kind_mismatch" });
      continue;
    }
    const allowed = new Set(cf.flatMap(factNumbers));
    const text = `${ins.text_en} ${ins.text_kn ?? ""}`;
    if (numbersIn(text).some((x) => !allowed.has(x))) {
      dropped.push({ kind: ins.kind, reason: "invented_number" });
      continue;
    }
    const citedItems = new Set(cf.map(itemOf).filter(Boolean));
    const lower = text.toLowerCase();
    if (allItems.some((name) => !citedItems.has(name) && lower.includes(name.toLowerCase()))) {
      dropped.push({ kind: ins.kind, reason: "unsupported_name" });
      continue;
    }
    // Kannada is only kept when it really is Kannada script (a model sometimes copies the English).
    kept.push({ ...ins, text_kn: ins.text_kn && /[ಀ-೿]/.test(ins.text_kn) ? ins.text_kn : null });
  }
  if (kept.length < 2) return { ...templateSummary(facts, "too_few_valid"), dropped };
  return { source: "ai", templateReason: null, insights: kept, dropped };
}

const NUTRIENT_WORD: Record<FactNutrient, string> = { total_sugars: "sugar", sodium: "sodium", saturated_fat: "saturated fat" };

/** Deterministic summary from the facts alone. English only (Kannada needs native review before templating). */
export function templateSummary(facts: BillFact[], reason: BillSummary["templateReason"]): BillSummary {
  const out: Insight[] = [];
  for (const [kind, nutrient] of Object.entries(TOP) as [InsightKind, FactNutrient][]) {
    const items = facts.filter((f): f is Extract<BillFact, { kind: "item_amount" }> => f.kind === "item_amount" && f.nutrientId === nutrient);
    if (!items.length) continue;
    const top = items.reduce((a, b) => (new Decimal(b.value).gt(a.value) ? b : a));
    out.push({ kind, text_en: `Most of the ${NUTRIENT_WORD[nutrient]} in this bill comes from ${top.item} (${top.display}).`, text_kn: null, fact_ids: [top.id] });
  }
  const missing = facts.filter((f) => f.kind === "missing" && f.nutrientId === null);
  if (missing.length)
    out.push({ kind: "missing_data", text_en: `${missing.length} item(s) have no nutrition information, so the totals are partial.`, text_kn: null, fact_ids: missing.slice(0, 4).map((f) => f.id) });
  const sus = facts.filter((f) => f.kind === "suspicious");
  if (sus.length) out.push({ kind: "suspicious_record", text_en: `Check the packet of ${(sus[0] as { item: string }).item}: its record looks inconsistent.`, text_kn: null, fact_ids: [sus[0].id] });
  return { source: "template", templateReason: reason, insights: out, dropped: [] };
}
