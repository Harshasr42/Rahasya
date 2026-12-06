"use client";
import { Header, NavRow, Page } from "@/components/ui";
import { PhotoBanner } from "@/components/PhotoBanner";
import { IconBasket, IconCheck, IconFlag, IconInfo, IconStar, IconClock } from "@/components/icons";
import { t } from "@/lib/i18n";
import { LanguageSwitch } from "@/components/LanguageSwitch";

// More: everything that acts on what you found, plus the sample data and the sources. Only working items are listed.
const SAMPLES = [
  ["/barcode?fixture=barcode", "home.sampleBarcode"],
  ["/scan?fixture=clear", "home.fixtureClear"],
  ["/scan?fixture=partial", "home.fixturePartial"],
  ["/scan?fixture=unreadable", "home.fixtureUnreadable"],
  ["/search?fixture=catalogue", "home.sampleSearch"],
  ["/retail?fixture=retail", "home.sampleRetail"],
] as const;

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

        {/* Quiet, last: build notes and sample data for reviewers, kept out of the everyday list. */}
        <section aria-labelledby="build-h" className="mt-10 opacity-90">
          <h2 id="build-h" className="text-base font-semibold text-ink-2">
            {t("moreHub.buildTitle")}
          </h2>
          <p className="text-[14px] text-ink-3">{t("moreHub.buildNote")}</p>
          <div className="mt-2 divide-y divide-line overflow-hidden rounded-2xl border border-line bg-surface/70">
            <NavRow href="/more/judges" icon={<IconCheck size={20} />} title={t("moreHub.judges")} note={t("moreHub.judgesNote")} />
            <NavRow href="/journey" icon={<IconClock size={20} />} title={t("moreHub.journey")} note={t("moreHub.journeyNote")} />
            <NavRow href="/more/judges" icon={<IconInfo size={20} />} title={t("moreHub.whatsapp")} note={t("moreHub.whatsappNote")} />
            {SAMPLES.map(([href, key]) => (
              <NavRow key={href} href={href} icon={<IconStar size={20} />} title={t(key)} />
            ))}
          </div>
        </section>
      </Page>
    </>
  );
}
