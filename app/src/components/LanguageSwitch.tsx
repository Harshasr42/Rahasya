"use client";
import { setLanguage, useLanguage } from "./LanguageRoot";
import { t } from "@/lib/i18n";

/** English / ಕನ್ನಡ, kept on this device. */
export function LanguageSwitch() {
  const lang = useLanguage();
  return (
    <div className="px-4 py-3">
      <p className="font-headline text-title-md text-on-surface">{t("moreHub.language")}</p>
      <div role="radiogroup" aria-label={t("moreHub.language")} className="mt-2 flex gap-2">
        {(["en", "kn"] as const).map((l) => (
          <button
            key={l}
            type="button"
            role="radio"
            aria-checked={lang === l}
            lang={l}
            onClick={() => setLanguage(l)}
            className={`min-h-11 rounded-full border px-gutter-lg font-label text-label-md ${lang === l ? "border-primary bg-primary text-on-primary" : "border-outline-variant bg-surface-container-low text-on-surface"}`}
          >
            {t(`lang.${l}`, {}, "en")}
          </button>
        ))}
      </div>
      <p className="mt-1 font-body text-body-sm text-on-surface-variant">{t("moreHub.languageNote")}</p>
    </div>
  );
}
