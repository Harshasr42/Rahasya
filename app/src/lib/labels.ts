// User-facing wording helpers; all strings come from messages/*.json.
import { t, type Lang } from "./i18n";
import type { NutrientRecord, Portion, Source } from "@/types/nutrition";

export function basisLabel(r: Pick<NutrientRecord, "basis" | "servingQty" | "servingUnit">): string {
  switch (r.basis) {
    case "per_100g":
      return t("basis.per_100g");
    case "per_100ml":
      return t("basis.per_100ml");
    case "per_pack":
      return t("basis.per_pack");
    case "per_serving":
      return r.servingQty && r.servingUnit ? t("basis.per_serving", { qty: r.servingQty, unit: r.servingUnit }) : t("basis.per_serving_unknown");
    default:
      return t("reason.basis_unclear");
  }
}

export const SOURCE_KEY: Record<Source, string> = {
  package_photo: "scan.fromPhoto",
  user_correction: "scan.fromCorrection",
  user_entry: "scan.fromEntry",
  catalogue_double_transcription: "scan.fromCatalogue",
  manufacturer: "scan.fromManufacturer",
  open_food_facts: "scan.fromOpenFoodFacts",
  community: "scan.fromCommunity",
  web: "scan.fromWeb",
  other_pack: "scan.fromOtherPack",
  estimate: "scan.fromEstimate",
};
export const sourceLabel = (s: Source) => t(SOURCE_KEY[s]);

export function printedLine(r: NutrientRecord): string {
  if (r.declaredValue === null) return t(`reason.${r.unavailableReason ?? "not_extracted"}`);
  return `${r.declaredValue} ${r.declaredUnit ?? ""} ${basisLabel(r)}`.replace(/\s+/g, " ").trim();
}

export function portionLabel(p: Portion, servingUnit?: string | null, lang?: Lang): string {
  switch (p.kind) {
    case "servings":
      return `${p.count} ${t(p.count === "1" ? "family.serving" : "family.servings", {}, lang)}`;
    case "quantity":
      return `${p.value} ${p.unit}`;
    case "pieces":
      return `${p.count} ${t("family.pieces", {}, lang)}`;
    case "pack":
      return p.fraction === "1" ? t("family.wholePack", {}, lang) : `${p.fraction} × ${t("family.wholePack", {}, lang)}${servingUnit ? "" : ""}`;
  }
}
