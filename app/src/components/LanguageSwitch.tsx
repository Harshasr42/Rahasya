"use client";
import { setLanguage, useLanguage } from "./LanguageRoot";
import { t } from "@/lib/i18n";

/** English / ಕನ್ನಡ, kept on this device. */
export function LanguageSwitch() {
  const lang = useLanguage();
  return (
    <div className="px-4 py-3">
      <p className="font-bold">{t("moreHub.language")}</p>
      <div role="radiogroup" aria-label={t("moreHub.language")} className="mt-2 flex gap-2">
        {(["en", "kn"] as const).map((l) => (
          <button
            key={l}
            type="button"
            role="radio"
            aria-checked={lang === l}
            lang={l}
            onClick={() => setLanguage(l)}
            className={`pressable min-h-11 rounded-full border px-4 font-bold ${lang === l ? "border-primary bg-primary" : "border-line-strong bg-surface"}`}
          >
            {t(`lang.${l}`, {}, "en")}
          </button>
        ))}
      </div>
      <p className="mt-1 text-[13px] text-ink-3">{t("moreHub.languageNote")}</p>
    </div>
  );
}
