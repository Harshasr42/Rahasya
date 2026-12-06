"use client";
import Image from "next/image";
import Link from "next/link";
import { t, tList } from "@/lib/i18n";
import { RecentList } from "@/components/RecentList";
import { IconBarcode, IconCamera, IconChevron, IconSearch } from "@/components/icons";
import { Header, Page } from "@/components/ui";

// Scan (home): one question and one main action over a photograph of the kitchen this is for, then what RAHASYA
// does as arched photo cards (the signature shape), then recently checked products.
const WHAT: readonly (readonly [string, string, string, string?])[] = [
  ["scan", "/barcode", "/photos/scan-snacks.jpg"],
  ["compare", "/compare", "/photos/compare-jars.jpg"],
  ["family", "/family", "/photos/family-thali.jpg"],
  ["saved", "/saved", "/photos/saved-spoons.jpg", "15% 40%"],
  ["act", "/more", "/photos/retail-kirana.jpg"],
];

export default function Home() {
  return (
    <>
      <Header sample={false} />
      <Page wide>
        <section aria-labelledby="ask-h" className="relative -mx-1 overflow-hidden arch border border-line lg:mx-0 lg:grid lg:grid-cols-[1fr_minmax(0,27rem)] lg:items-center lg:gap-12 lg:overflow-visible lg:rounded-none lg:border-0">
          <div className="absolute inset-0 overflow-hidden lg:relative lg:order-2 lg:h-[34rem] lg:arch-lg lg:border lg:border-line">
            <Image src="/photos/hero-spices.jpg" alt="" fill priority sizes="(min-width: 1024px) 27rem, 100vw" className="photo-settle object-cover" />
            <div className="scrim-b absolute inset-0 lg:hidden" />
          </div>
          <div className="reveal relative px-5 pb-6 pt-40 sm:pt-64 lg:order-1 lg:p-0">
            <h1 id="ask-h" className="text-[2.5rem] leading-[1.02] sm:text-[3.25rem] lg:text-[4rem]">
              {t("home.ask")}
            </h1>
            <p className="mt-3 max-w-[44ch] text-ink-2 lg:text-lg">{t("home.askNote")}</p>
            <div className="mt-6">
              <Link
                href="/barcode"
                className="pressable inline-flex min-h-14 w-full items-center gap-3 rounded-full bg-primary py-2 pl-2 pr-6 shadow-[var(--shadow-lift)] hover:bg-primary-ink sm:w-auto"
              >
                <span className="grid size-11 shrink-0 place-items-center rounded-full bg-on-primary/10">
                  <IconBarcode size={24} />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-lg font-extrabold leading-tight">{t("home.scanBarcode")}</span>
                  <span className="block text-[14px] leading-tight opacity-80">{t("home.scanBarcodeNote")}</span>
                </span>
                <IconChevron size={20} className="shrink-0" />
              </Link>
            </div>
            <div className="mt-3 flex flex-wrap gap-2">
              <Link href="/scan" className="pressable inline-flex min-h-11 items-center gap-2 rounded-full border border-line-strong bg-surface/70 px-4 font-bold backdrop-blur hover:bg-muted">
                <IconCamera size={18} className="text-primary" />
                {t("home.photoShort")}
              </Link>
              <Link href="/search" className="pressable inline-flex min-h-11 items-center gap-2 rounded-full border border-line-strong bg-surface/70 px-4 font-bold backdrop-blur hover:bg-muted">
                <IconSearch size={18} className="text-primary" />
                {t("home.searchShort")}
              </Link>
            </div>
          </div>
        </section>

        <section aria-labelledby="what-h" className="mt-10">
          <h2 id="what-h" className="text-2xl">
            {t("home.whatTitle")}
          </h2>
          <ul className="stagger -mx-4 mt-4 flex snap-x snap-mandatory gap-3 overflow-x-auto px-4 pb-2 [scrollbar-width:none] lg:mx-0 lg:grid lg:grid-cols-5 lg:overflow-visible lg:px-0">
            {WHAT.map(([k, href, photo, pos]) => {
              const [title, note, action] = tList(`home.what.${k}`);
              return (
                <li key={k} className="w-[15rem] shrink-0 snap-start lg:w-auto">
                  <Link href={href} className="pressable zoom-on-hover flex h-full flex-col overflow-hidden arch border border-line bg-surface shadow-[var(--shadow-soft)]">
                    <span className="relative block h-48 overflow-hidden">
                      <Image src={photo} alt="" fill sizes="(min-width: 1024px) 18vw, 240px" className="object-cover" style={pos ? { objectPosition: pos } : undefined} />
                    </span>
                    <span className="flex flex-1 flex-col items-center px-4 pb-4 pt-4 text-center">
                      <span className="font-[family-name:var(--font-display)] text-2xl font-semibold leading-tight text-primary-ink lg:text-[1.375rem]">{title}</span>
                      <span className="mt-1 text-[14px] leading-snug text-ink-2">{note}</span>
                      <span className="mt-4 inline-flex min-h-10 items-center rounded-full bg-primary-wash px-5 text-[14px] font-bold text-primary-ink">{action}</span>
                    </span>
                  </Link>
                </li>
              );
            })}
          </ul>
        </section>

        <section aria-labelledby="recent-h" className="mt-10 lg:max-w-2xl">
          <h2 id="recent-h" className="text-2xl">
            {t("home.recentTitle")}
          </h2>
          <p className="text-[14px] text-ink-3">{t("home.recentNote")}</p>
          <RecentList limit={5} />
        </section>
      </Page>
    </>
  );
}
