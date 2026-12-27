// The basket as a WhatsApp message the customer sends from their own phone: the link and the biggest sources. This
// module never receives family data, so none can be in the text.
import { t, type Lang } from "@/lib/i18n";
import type { Contributor, Takeaways } from "@/retail/basketInsights";

const list = (xs: Contributor[]) => xs.map((c) => `${c.item} (${c.display})`).join(", ");
export function basketMessage(url: string, ins: Takeaways, lang?: Lang): string {
  return [
    t("bshare.p3.msgHeader", {}, lang),
    ins.topSugar.length ? t("bshare.p3.msgSugar", { list: list(ins.topSugar) }, lang) : null,
    ins.topSodium.length ? t("bshare.p3.msgSodium", { list: list(ins.topSodium) }, lang) : null,
    "",
    url,
    "",
    t("share.footer", {}, lang),
  ]
    .filter((x) => x !== null)
    .join("\n");
}
