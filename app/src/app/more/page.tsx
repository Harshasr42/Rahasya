"use client";
import { Header, NavRow, Page } from "@/components/ui";
import { PhotoBanner } from "@/components/PhotoBanner";
import { IconBasket, IconFlag, IconInfo } from "@/components/icons";
import { t } from "@/lib/i18n";
import { LanguageSwitch } from "@/components/LanguageSwitch";

// More: everything that acts on what you found, plus privacy and sources.

export default function MorePage() {
  return (
    <>
      <Header sample={false} />
      <Page>
        <PhotoBanner src="/photos/retail-kirana.jpg" />
        <h1 className="text-[2rem] font-semibold leading-tight">{t("moreHub.title")}</h1>
        <div className="mt-5 divide-y divide-line overflow-hidden rounded-2xl border border-line bg-surface shadow-[var(--shadow-soft)]">
          <NavRow href="/retail" icon={<IconBasket size={22} />} title={t("moreHub.retail")} note={t("moreHub.retailNote")} />
          <NavRow href="/product" icon={<IconFlag size={22} />} title={t("moreHub.concern")} note={t("moreHub.concernNote")} />
          <LanguageSwitch />
          <NavRow href="/more/privacy" icon={<IconInfo size={22} />} title={t("moreHub.privacy")} note={t("moreHub.privacyNote")} />
          <NavRow href="/about" icon={<IconInfo size={22} />} title={t("moreHub.about")} note={t("moreHub.aboutNote")} />
        </div>
      </Page>
    </>
  );
}
