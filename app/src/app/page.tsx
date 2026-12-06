"use client";
import Link from "next/link";
import { t, tList } from "@/lib/i18n";
import { RecentList } from "@/components/RecentList";
import { LabelDecodeHero } from "@/components/LabelDecodeHero";
import { IconBarcode, IconBasket, IconBookmark, IconCamera, IconChevron, IconCompare, IconSearch, IconUsers } from "@/components/icons";
import { Header, Page } from "@/components/ui";

// Scan (home): one question — "What are you checking?" — one main action (scan the barcode), two other ways to find
// a product, and one tap back to recently checked ones. Sample data lives under More, not here.
const WHAT = [
  ["scan", "/barcode", IconBarcode],
  ["compare", "/compare", IconCompare],
  ["family", "/family", IconUsers],
  ["saved", "/saved", IconBookmark],
  ["act", "/more", IconBasket],
] as const;

export default function Home() {
  return (
    <>
      <Header sample={false} />
      <Page wide className="lg:grid lg:grid-cols-[1fr_minmax(0,26rem)] lg:gap-x-12">
        <div className="min-w-0">
          <h1 className="text-[2rem] font-extrabold leading-[1.08] sm:text-[2.5rem]">{t("home.ask")}</h1>
          <p className="mt-2 max-w-[48ch] text-ink-2">{t("home.askNote")}</p>

          <Link
            href="/barcode"
            className="pressable mt-5 flex min-h-24 items-center gap-4 rounded-2xl bg-primary px-5 py-4 shadow-[var(--shadow-lift)] hover:bg-primary-ink"
          >
            <span className="grid size-14 shrink-0 place-items-center rounded-xl bg-white/15">
              <IconBarcode size={30} />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block text-xl font-extrabold">{t("home.scanBarcode")}</span>
              <span className="block text-[15px] text-white/90">{t("home.scanBarcodeNote")}</span>
            </span>
            <IconChevron size={22} className="shrink-0" />
          </Link>

          <div className="mt-3 grid grid-cols-2 gap-3">
            <Link href="/scan" className="pressable flex min-h-20 flex-col justify-center gap-1 rounded-2xl border border-line bg-surface px-4 py-3 shadow-[var(--shadow-soft)] hover:bg-muted">
              <IconCamera size={22} className="text-primary" />
              <span className="font-bold leading-tight">{t("home.photoShort")}</span>
            </Link>
            <Link href="/search" className="pressable flex min-h-20 flex-col justify-center gap-1 rounded-2xl border border-line bg-surface px-4 py-3 shadow-[var(--shadow-soft)] hover:bg-muted">
              <IconSearch size={22} className="text-primary" />
              <span className="font-bold leading-tight">{t("home.searchShort")}</span>
            </Link>
          </div>

          <section aria-labelledby="what-h" className="mt-8">
            <h2 id="what-h" className="text-lg font-extrabold">
              {t("home.whatTitle")}
            </h2>
            <ul className="mt-2 grid gap-2 sm:grid-cols-2">
              {WHAT.map(([k, href, Icon]) => {
                const [title, note] = tList(`home.what.${k}`);
                return (
                  <li key={k}>
                    <Link href={href} className="pressable flex min-h-16 items-center gap-3 rounded-2xl border border-line bg-surface px-4 py-3 hover:bg-muted">
                      <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-primary-wash text-primary">
                        <Icon size={20} />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block font-bold">{title}</span>
                        <span className="block text-[14px] text-ink-2">{note}</span>
                      </span>
                      <IconChevron size={18} className="shrink-0 text-ink-3" />
                    </Link>
                  </li>
                );
              })}
            </ul>
          </section>

          <section aria-labelledby="recent-h" className="mt-8">
            <h2 id="recent-h" className="text-lg font-extrabold">
              {t("home.recentTitle")}
            </h2>
            <p className="text-[14px] text-ink-3">{t("home.recentNote")}</p>
            <RecentList limit={5} />
          </section>
        </div>
        <aside className="hidden lg:block lg:pt-2" aria-label={t("home.heroPeople")}>
          <LabelDecodeHero />
        </aside>
      </Page>
    </>
  );
}
