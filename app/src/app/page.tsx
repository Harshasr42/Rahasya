"use client";
import Image from "next/image";
import Link from "next/link";
import { t, tList } from "@/lib/i18n";
import { IconBarcode, IconCamera, IconChevron, IconSearch } from "@/components/icons";
import { Header, Page } from "@/components/ui";

// Landing: one promise, one main action, and four doors into the app. Nothing else competes for attention.
const DOORS: readonly (readonly [string, string, string, string?])[] = [
  ["scan", "/barcode", "/photos/scan-snacks.jpg"],
  ["compare", "/compare", "/photos/compare-jars.jpg"],
  ["family", "/family", "/photos/family-thali.jpg"],
  ["saved", "/saved", "/photos/saved-spoons.jpg", "15% 40%"],
];

export default function Home() {
  return (
    <>
      <Header sample={false} />
      <Page wide>
        <section aria-labelledby="hero-h" className="relative -mx-1 overflow-hidden arch border border-line lg:mx-0 lg:grid lg:min-h-[calc(100svh-9rem)] lg:grid-cols-[1fr_minmax(0,26rem)] lg:items-center lg:gap-16 lg:overflow-visible lg:rounded-none lg:border-0">
          <div className="absolute inset-0 overflow-hidden lg:relative lg:order-2 lg:h-[36rem] lg:arch-lg lg:border lg:border-line lg:shadow-[var(--shadow-lift)]">
            <Image src="/photos/hero-spices.jpg" alt="" fill priority sizes="(min-width: 1024px) 26rem, 100vw" className="photo-settle object-cover" />
            <div className="scrim-b absolute inset-0 lg:hidden" />
          </div>
          <div className="reveal relative px-5 pb-7 pt-48 sm:pt-72 lg:order-1 lg:p-0">
            <p className="eyebrow text-primary-ink">{t("home.eyebrow")}</p>
            <h1 id="hero-h" className="mt-3 text-[3rem] leading-[0.98] sm:text-[4rem] lg:text-[5.75rem]">
              {t("home.heroA")} <em className="text-primary-ink">{t("home.heroB")}</em>
            </h1>
            <p className="mt-5 max-w-[38ch] text-lg text-ink-2">{t("home.heroNote")}</p>
            <div className="mt-8 flex flex-wrap items-center gap-x-2 gap-y-3">
              <Link
                href="/barcode"
                className="pressable inline-flex min-h-14 w-full items-center gap-3 rounded-full bg-primary py-2 pl-2 pr-6 text-lg font-semibold shadow-[var(--shadow-lift)] hover:bg-primary-ink sm:w-auto"
              >
                <span className="grid size-10 shrink-0 place-items-center rounded-full bg-on-primary/15">
                  <IconBarcode size={22} />
                </span>
                <span className="flex-1">{t("home.scanBarcode")}</span>
                <IconChevron size={20} className="shrink-0" />
              </Link>
              <Link href="/scan" className="pressable inline-flex min-h-11 items-center gap-2 rounded-full px-3 text-[15px] font-medium text-ink-2 hover:bg-surface/70 hover:text-ink">
                <IconCamera size={18} className="text-primary" />
                {t("home.photoShort")}
              </Link>
              <Link href="/search" className="pressable inline-flex min-h-11 items-center gap-2 rounded-full px-3 text-[15px] font-medium text-ink-2 hover:bg-surface/70 hover:text-ink">
                <IconSearch size={18} className="text-primary" />
                {t("home.searchShort")}
              </Link>
            </div>
          </div>
        </section>

        <section aria-labelledby="doors-h" className="mt-14 lg:mt-8">
          <h2 id="doors-h" className="eyebrow text-ink-3">
            {t("home.exploreTitle")}
          </h2>
          <ul className="stagger -mx-4 mt-5 flex snap-x snap-mandatory gap-4 overflow-x-auto px-4 pb-2 [scrollbar-width:none] lg:mx-0 lg:grid lg:grid-cols-4 lg:gap-6 lg:overflow-visible lg:px-0">
            {DOORS.map(([k, href, photo, pos]) => {
              const [title] = tList(`home.what.${k}`);
              return (
                <li key={k} className="w-[13rem] shrink-0 snap-start lg:w-auto">
                  <Link href={href} className="pressable zoom-on-hover group block">
                    <span className="relative block aspect-[4/5] overflow-hidden arch border border-line shadow-[var(--shadow-soft)]">
                      <Image src={photo} alt="" fill sizes="(min-width: 1024px) 22vw, 208px" className="object-cover" style={pos ? { objectPosition: pos } : undefined} />
                    </span>
                    <span className="mt-3 flex items-center justify-between gap-2 px-1">
                      <span className="font-[family-name:var(--font-display)] text-2xl text-ink">{title}</span>
                      <IconChevron size={18} className="text-primary-ink transition-transform duration-200 group-hover:translate-x-1" />
                    </span>
                  </Link>
                </li>
              );
            })}
          </ul>
        </section>
      </Page>
    </>
  );
}
