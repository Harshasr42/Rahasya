"use client";
// Plain "what this comparison is based on" panel: which database was searched, whether YOUR product was found in
// it, and where YOUR product's values come from. Counts are the server's real counts; nothing here claims the
// community data was verified against the packet.
import { t } from "@/lib/i18n";
import type { Coverage } from "@/lib/off/candidates";
import type { MatchInfo } from "@/lib/match";
import type { ResolvedProduct } from "@/lib/productName";

const FOUND: Record<MatchInfo["status"], string | null> = {
  EXACT_MATCH: "basis.found",
  LIKELY_MATCH: "basis.found",
  AMBIGUOUS_MATCH: "basis.similar",
  NO_MATCH: "basis.noMatch",
  NOT_FOUND: "basis.notFound",
  NOT_CHECKED: null,
};

export function DataBasis({ cov, category, resolved, match }: { cov: Coverage; category: string; resolved: ResolvedProduct; match?: MatchInfo }) {
  const found = match ? FOUND[match.status] : null;
  return (
    <section aria-label={t("basis.title")} className="mt-3 max-w-[60ch] rounded-2xl border border-line bg-surface/80 p-4 text-[14px] leading-relaxed text-ink-2">
      <h3 className="text-[15px] font-semibold text-ink">{t("basis.title")}</h3>
      <ul className="mt-2 space-y-1">
        <li>{t("basis.searched", { fetched: cov.fetched, total: cov.totalMatchingRecords, category })}</li>
        <li>{t("basis.valid", { eligible: cov.eligible })}{(cov.suspicious ?? 0) > 0 && ` ${t("why.suspicious", { n: cov.suspicious })}`}</li>
        {found && <li>{t(found)}</li>}
        <li>{t(`basis.values_${resolved.valuesSource}`)}</li>
        <li>{t("basis.notChecked")}</li>
      </ul>
    </section>
  );
}
