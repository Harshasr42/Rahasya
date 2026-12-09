// The bill summary people can use. Pure and tested; all amounts come from the Nutrition Engine (calculate()).
// - Only CONFIRMED lines (barcode, or the user tapped Yes) contribute values, the at-a-glance ranking, saving and the
//   WhatsApp nutrition lines. Everything else is listed as "check these on the packet".
// - Pack size, quantity bought and the total bought stay separate ("2 × 100 g pack (200 g bought)"). A weighed line uses
//   its sold weight; its pack size is never used.
// - At a glance ranks within groups that really compare: same nutrient, same declared unit, same per-100 basis. Salt
//   and sodium are separate nutrients and never ranked together. No thresholds, no health claims, no group under 2,
//   and no "ranking" of items whose values are all the same.
// - Family data never enters anything built here (the family check runs on the device, in the screen only).
import Decimal from "decimal.js";
import { calculate } from "@/nutrition/engine";
import { formatNutrient, type DisplayUnit } from "@/nutrition/format";
import { parsePack } from "@/products/normalise";
import { t, type Lang } from "@/lib/i18n";
import type { BlockReason, NutrientId, NutrientRecord } from "@/types/nutrition";
import { billTotal, confirmedBy, KEY_NUTRIENTS, rupees, unitPrice, type Line } from "./basket";
import { itemName } from "./billFacts";

export const isConfirmed = (l: Line) => l.lookup.k === "nutrition" && confirmedBy(l) !== null;

const qtyText = (amount: Decimal, unit: "g" | "ml") =>
  amount.gte(1000) ? `${amount.div(1000).toDecimalPlaces(3).toString()} ${unit === "g" ? "kg" : "L"}` : `${amount.toDecimalPlaces(3).toString()} ${unit}`;

export type Purchase =
  | { kind: "weighed"; amount: Decimal; unit: "g" | "ml" }
  /** total = pack × count × qty, only when the pack size is known. */
  | { kind: "packs"; qty: number; pack: { qty: Decimal; unit: "g" | "ml"; count: number } | null; total: Decimal | null };

export function purchase(l: Line): Purchase {
  const sold = l.bill?.soldWeight;
  if (sold) return { kind: "weighed", amount: new Decimal(sold.amount), unit: sold.unit };
  const printed = parsePack(l.bill?.packText);
  const rec = l.lookup.k === "nutrition" && l.lookup.product.netQty && (l.lookup.product.netUnit === "g" || l.lookup.product.netUnit === "ml") ? parsePack(`${l.lookup.product.netQty} ${l.lookup.product.netUnit}`) : null;
  const p = printed.qty ? printed : rec;
  if (!p?.qty || !p.unit) return { kind: "packs", qty: l.qty, pack: null, total: null };
  const pack = { qty: new Decimal(p.qty), unit: p.unit, count: p.count ?? 1 };
  return { kind: "packs", qty: l.qty, pack, total: pack.qty.mul(pack.count).mul(l.qty) };
}

export function purchaseText(p: Purchase, lang?: Lang): string {
  if (p.kind === "weighed") return t("retail.r.bought", { amount: qtyText(p.amount, p.unit) }, lang);
  if (!p.pack) return t("retail.r.units", { n: p.qty }, lang);
  const pack = `${p.pack.count > 1 ? `${p.pack.count} × ` : ""}${qtyText(p.pack.qty, p.pack.unit)}`;
  return t("retail.r.packs", { n: p.qty, pack, total: qtyText(p.total!, p.pack.unit) }, lang);
}

const fmt = (c: ReturnType<typeof calculate>) => (c.blocked ? null : formatNutrient(c.value, c.unit as DisplayUnit));
const per100Record = (nutrients: NutrientRecord[], id: NutrientId) =>
  nutrients.find((n) => n.nutrientId === id && n.declaredValue !== null && (n.basis === "per_100g" || n.basis === "per_100ml"));

export interface ItemCard {
  id: string;
  name: string;
  confirmedBy: "barcode" | "user" | null;
  /** Trust Engine provenance of the VALUES, unchanged by who confirmed the identity. */
  source: "open_food_facts" | "catalogue" | "sample" | null;
  purchase: string;
  basisUnit: "g" | "ml" | null;
  per100: { nutrientId: NutrientId; display: string | null }[];
  /** Whole purchase, from the engine; `blocked` says why it can't be worked out. */
  whole: { nutrientId: NutrientId; display: string | null }[] | { blocked: BlockReason };
}

export function itemCard(l: Line, lang?: Lang): ItemCard {
  const p = purchase(l);
  const base = { id: l.id, name: itemName(l), confirmedBy: confirmedBy(l), purchase: purchaseText(p, lang) };
  if (!isConfirmed(l) || l.lookup.k !== "nutrition") return { ...base, source: null, basisUnit: null, per100: [], whole: { blocked: "not_confirmed" } };
  const { nutrients, source } = l.lookup;
  const recs = KEY_NUTRIENTS.map((id) => [id, per100Record(nutrients, id)] as const);
  const basis = recs.find(([, r]) => r)?.[1]?.basis;
  const basisUnit = basis === "per_100ml" ? "ml" : basis === "per_100g" ? "g" : null;
  const per100 = recs.map(([nutrientId, r]) => ({ nutrientId, display: r ? fmt(calculate(r, { kind: "quantity", value: "100", unit: r.basis === "per_100ml" ? "ml" : "g" })) : null }));
  const amount = p.kind === "weighed" ? { value: p.amount, unit: p.unit } : p.total && p.pack ? { value: p.total, unit: p.pack.unit } : null;
  let whole: ItemCard["whole"];
  if (!amount) whole = { blocked: "pack_size_unknown" };
  else {
    const calcs = recs.map(([nutrientId, r]) => ({ nutrientId, c: r ? calculate(r, { kind: "quantity", value: amount.value.toString(), unit: amount.unit }) : null }));
    const firstBlocked = calcs.find((x) => x.c?.blocked)?.c;
    whole = calcs.some((x) => x.c && !x.c.blocked) ? calcs.map(({ nutrientId, c }) => ({ nutrientId, display: c ? fmt(c) : null })) : { blocked: firstBlocked?.blocked ? firstBlocked.reason : "unit_mismatch" };
  }
  return { ...base, source, basisUnit, per100, whole };
}

export const GLANCE_NUTRIENTS: NutrientId[] = ["total_sugars", "saturated_fat", "sodium", "salt"];
export interface GlanceGroup {
  nutrientId: NutrientId;
  basis: "g" | "ml";
  items: { name: string; display: string }[];
}

export function atAGlance(lines: Line[]): GlanceGroup[] {
  const groups = new Map<string, { nutrientId: NutrientId; basis: "g" | "ml"; items: { name: string; value: Decimal; display: string }[] }>();
  for (const l of lines) {
    if (!isConfirmed(l) || l.lookup.k !== "nutrition") continue;
    for (const id of GLANCE_NUTRIENTS) {
      const r = per100Record(l.lookup.nutrients, id);
      if (!r) continue;
      const basis = r.basis === "per_100ml" ? "ml" : "g";
      const c = calculate(r, { kind: "quantity", value: "100", unit: basis });
      if (c.blocked) continue;
      const key = `${id}|${c.unit}|${basis}`;
      const g = groups.get(key) ?? { nutrientId: id, basis, items: [] };
      g.items.push({ name: itemName(l), value: c.value, display: formatNutrient(c.value, c.unit as DisplayUnit) });
      groups.set(key, g);
    }
  }
  return [...groups.values()]
    .filter((g) => g.items.length >= 2 && g.items.some((i) => !i.value.eq(g.items[0].value))) // all equal: nothing to rank
    .map((g) => ({ nutrientId: g.nutrientId, basis: g.basis, items: g.items.sort((a, b) => b.value.comparedTo(a.value) || a.name.localeCompare(b.name)).slice(0, 3).map(({ name, display }) => ({ name, display })) }));
}

export const glanceText = (g: GlanceGroup, lang?: Lang) =>
  t("retail.r.glance", { nutrient: t(`nutrient.${g.nutrientId}`, {}, lang).toLowerCase(), unit: g.basis, list: g.items.map((i) => `${i.name} (${i.display})`).join(", ") }, lang);

const MSG_NUTRIENTS: NutrientId[] = ["total_sugars", "saturated_fat", "sodium"];

// ---- WhatsApp (customer-consented; opened for the customer to send) ----
export function buildMessage(lines: Line[], opts: { includePrices: boolean; storeName: string; appUrl: string; lang?: Lang }): string {
  const lang = opts.lang;
  const price = (l: Line) => (opts.includePrices && unitPrice(l) ? ` — ${rupees(unitPrice(l)!.paise * l.qty)}` : "");
  const confirmed = lines.filter(isConfirmed);
  const others = lines.filter((l) => !isConfirmed(l));
  const out: string[] = [t("retail.r.msgHeader", { store: opts.storeName }, lang), ""];
  const glance = atAGlance(lines);
  if (glance.length) out.push(...glance.map((g) => glanceText(g, lang)), "");
  confirmed.forEach((l, i) => {
    const card = itemCard(l, lang);
    const vals = MSG_NUTRIENTS.map((id) => [id, card.per100.find((r) => r.nutrientId === id)?.display] as const)
      .filter(([, d]) => d)
      .map(([id, d]) => `${t(`nutrient.${id}`, {}, lang)} ${d}`);
    const per = vals.length ? ` · ${t("retail.per100", { unit: card.basisUnit ?? "g" }, lang)}: ${vals.join(", ")}` : "";
    out.push(`${i + 1}. ${card.name} · ${card.purchase}${per}${price(l)}`);
  });
  if (others.length) {
    if (confirmed.length) out.push("");
    out.push(t("retail.r.msgCheck", {}, lang), ...others.map((l) => `- ${itemName(l)}${price(l)}`));
  }
  if (opts.includePrices) {
    const tot = billTotal(lines);
    out.push("", `${t("retail.total", {}, lang)}: ${rupees(tot.paise)}${tot.partial ? ` (${t("retail.r.msgPartial", {}, lang)})` : ""}`);
  }
  out.push("", t("retail.r.msgFooter", { url: opts.appUrl }, lang));
  return out.join("\n");
}
