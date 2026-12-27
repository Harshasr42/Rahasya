// A family-check reason in words. Shared by the product page and the basket page.
import { t } from "@/lib/i18n";
import { amountText as show } from "./focus";
import type { FitReason } from "./productFit";

/** One plain sentence for a reason, using the label's own words and the member's own cited limit. */
export function fitLine(r: FitReason): string {
  switch (r.kind) {
    case "allergen":
      return r.state === "present" ? t("fit.allergen_present", { group: t(`fam.allergen.${r.group}`), words: r.evidence.join(", ") }) : t("fit.allergen_may", { group: t(`fam.allergen.${r.group}`) });
    case "diet":
      return t("fit.diet", { diet: t(`fam.diet.${r.diet}`), words: r.evidence.join(", ") });
    case "diet_may_contain":
      return t("fit.diet_may", { diet: t(`fam.diet.${r.diet}`), words: r.evidence.join(", ") });
    case "label_inconsistent":
      return t("fit.label_inconsistent");
    case "child":
      return t(`fit.child.${r.flag}`, { words: r.evidence.join(", ") });
    case "over_limit": {
      const v = { nutrient: t(`nutrient.${r.nutrientId}`), portion: show(r.nutrientId, r.portion), total: show(r.nutrientId, r.total), limit: show(r.nutrientId, r.ref.value), source: t(`fit.src.${r.ref.label}`) };
      return r.today ? t("fit.over_limit_today", { ...v, today: show(r.nutrientId, r.today) }) : t("fit.over_limit", v);
    }
    case "no_ingredients":
      return t(r.about === "allergen" ? "fit.no_ingredients_allergen" : "fit.no_ingredients_diet");
    case "not_this_label":
      return t("fit.not_this_label");
    case "not_declared":
      return t("fit.not_declared", { nutrient: t(`nutrient.${r.nutrientId}`), limit: show(r.nutrientId, r.ref.value) });
  }
}
