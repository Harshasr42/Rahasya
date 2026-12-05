"use client";
// Rahasya Connect P0 minimum (T-34, TC-RC-07): disclaimer shown before the official link.
import { t } from "@/lib/i18n";
import { IconExternal, IconFlag } from "./icons";

export const FSSAI_PORTAL = "https://foscos.fssai.gov.in/consumergrievance/Food";

export function ConcernLink({ onOpenPanel }: { onOpenPanel?: () => void }) {
  return (
    <section aria-label={t("rahasya.reportConcern")} className="mt-8 rounded-[22px] border-2 border-ink bg-card p-4">
      <div className="flex items-center gap-2">
        <IconFlag size={20} />
        <h2 className="text-lg font-extrabold">{t("rahasya.title")}</h2>
      </div>
      <p className="mt-1 text-[15px] text-ink-2">{t("rahasya.disclaimer")}</p>
      <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1">
        {onOpenPanel && (
          <button type="button" onClick={onOpenPanel} className="pressable min-h-11 rounded-xl border-2 border-ink bg-paper px-4 font-bold">
            {t("rahasya.reportConcern")}
          </button>
        )}
        <a href={FSSAI_PORTAL} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-11 items-center gap-1.5 font-bold underline decoration-turmeric decoration-2">
          {t("rahasya.reportLink")}
          <IconExternal size={16} />
        </a>
      </div>
    </section>
  );
}
