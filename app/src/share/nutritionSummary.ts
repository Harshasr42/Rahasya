// The text the user previews and sends on WhatsApp, built from the product in hand. Pure.
// - Only values the user confirmed, that passed every label check, or that come from a named source are included; the
//   message says when a label was not confirmed yet. Doubtful ones are left out. An estimate keeps its "≈" and range.
// - A value the label does not give is written as missing, never 0.
// - The sanity check's warning travels with the numbers.
// - Nothing about the family, the chosen member or their targets can appear: this module never receives it.
import { checkSanity } from "@/nutrition/sanity";
import { approxAmounts, displayName, quickRows, type ResolvedInfo } from "@/lib/productView";
import { portionLabel, SOURCE_KEY } from "@/lib/labels";
import { t, type Lang } from "@/lib/i18n";
import type { ProductInfo } from "@/contracts";
import type { NutrientId, NutrientRecord, Portion } from "@/types/nutrition";

const ORDER: NutrientId[] = ["energy", "protein", "carbohydrate", "total_sugars", "added_sugars", "fibre", "total_fat", "saturated_fat", "trans_fat", "sodium"];
const decoded = (r: NutrientRecord) => r.extractionState === "awaiting_confirmation" && r.evidenceStatus === "live_decoded";
const unconfirmed = (r: NutrientRecord) => (r.extractionState === "awaiting_confirmation" && !decoded(r)) || r.extractionState === "needs_review";

export function nutritionSummary(input: { product: ProductInfo; nutrients: NutrientRecord[]; ingredients?: string | null; finding?: ResolvedInfo }, portion: Portion, lang: Lang): string {
  const { product, nutrients } = input;
  const usable = nutrients.filter((r) => !unconfirmed(r));
  const rows = quickRows(usable, portion);
  const approx = approxAmounts(usable, portion);
  const lines = ORDER.flatMap((id) => {
    const record = nutrients.find((r) => r.nutrientId === id);
    if (!record) return [];
    const name = t(`nutrient.${id}`, {}, lang);
    if (unconfirmed(record)) return [`${name}: ${t("share.unconfirmed", {}, lang)}`];
    const row = rows.find((r) => r.nutrientId === id);
    const value = row?.kind === "calculated" ? (approx[id] ?? row.display) : null;
    return [`${name}: ${value ?? t("share.missing", {}, lang)}`];
  });
  const stated = usable.filter((r) => r.declaredValue !== null);
  const sources = [...new Set((stated.length ? stated : usable.slice(0, 1)).map((r) => r.source))].map((s) => (s === "other_pack" && input.finding?.fromPack ? t("product.fromPack", { pack: input.finding.fromPack }, lang) : t(SOURCE_KEY[s], {}, lang)));
  const suspicious = product.dataSource !== "estimate" && checkSanity(usable, input.ingredients).state === "suspicious";
  return [
    `*${[displayName(product.brand, product.name), product.variant].filter(Boolean).join(" · ") || t("share.unnamed", {}, lang)}*`,
    t("share.portion", { portion: portionLabel(portion, product.servingUnit, lang) }, lang),
    "",
    ...(lines.length ? lines : [t("share.noValues", {}, lang)]),
    "",
    sources.length ? t("share.source", { source: sources.join(", ") }, lang) : null,
    stated.some(decoded) ? t("share.notConfirmedYet", {}, lang) : null,
    suspicious ? t("share.sanity", {}, lang) : null,
    t("share.footer", {}, lang),
  ]
    .filter((x) => x !== null)
    .join("\n");
}

/** WhatsApp opens with the text; the user picks the chat and presses send. */
export const whatsappLink = (text: string) => `https://wa.me/?text=${encodeURIComponent(text)}`;
