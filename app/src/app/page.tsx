import Link from "next/link";
import { t } from "@/lib/i18n";
import { RecentList } from "@/components/RecentList";
import { LabelDecodeHero } from "@/components/LabelDecodeHero";
import { ScanStoryHero } from "@/components/ScanStoryHero";
import { IconBarcode, IconCamera, IconChevron, IconSearch } from "@/components/icons";
import { Wordmark } from "@/components/ui";

// Home: one question — "What product are you checking?" — three ways to find it, and one tap back to recent ones.
export default function Home() {
  const routes = [
    { href: "/barcode", icon: <IconBarcode size={26} />, title: "home.scanBarcode", note: "home.scanBarcodeNote", tag: "home.quick", primary: true },
    { href: "/scan", icon: <IconCamera size={26} />, title: "home.photoLabel", note: "home.photoLabelNote", tag: null, primary: false },
    { href: "/search", icon: <IconSearch size={26} />, title: "home.search", note: "home.searchNote", tag: null, primary: false },
  ] as const;
  const samples = [
    ["/barcode?fixture=barcode", "home.sampleBarcode"],
    ["/scan?fixture=clear", "home.fixtureClear"],
    ["/scan?fixture=partial", "home.fixturePartial"],
    ["/scan?fixture=unreadable", "home.fixtureUnreadable"],
    ["/search?fixture=catalogue", "home.sampleSearch"],
    ["/retail?fixture=retail", "home.sampleRetail"],
  ] as const;
  return (
    <main className="page-in mx-auto w-full max-w-xl px-4 pb-12 pt-4 lg:grid lg:max-w-6xl lg:grid-cols-[1fr_1fr] lg:gap-x-14 lg:px-8 lg:pt-8">
      <div className="hidden lg:col-start-2 lg:row-span-4 lg:row-start-1 lg:block lg:pt-20">
        <ScanStoryHero />
      </div>
      <div className="lg:col-start-1">
      <Wordmark />
      <h1 className="mt-7 font-[family-name:var(--font-display)] text-[2.9rem] font-extrabold leading-[0.98] tracking-[-0.035em] sm:text-7xl">
        <span className="block">{t("home.headline")}</span>
        <span className="text-gradient block [filter:drop-shadow(0_0_24px_rgb(245_165_36/0.35))]">{t("home.headline2")}</span>
        <span className="block">{t("home.headline3")}</span>
      </h1>
      <p className="mt-4 max-w-[52ch] text-lg text-ink-2">{t("home.subline")}</p>
      <div className="lg:hidden">
        <ScanStoryHero />
      </div>

      <section aria-labelledby="find-h" className="mt-6">
        <h2 id="find-h" className="text-xl font-extrabold">{t("home.findTitle")}</h2>
        <ul className="mt-2 space-y-2">
          {routes.map((r, i) => (
            <li key={r.href} className="rise" style={{ animationDelay: `${80 + i * 70}ms` }}>
              <Link
                href={r.href}
                className={`pressable flex min-h-20 items-center gap-4 rounded-2xl border-2 px-4 py-3 ${r.primary ? "sheen border-turmeric bg-turmeric" : "glass border-transparent"}`}
              >
                <span className={`relative grid size-12 shrink-0 place-items-center overflow-hidden rounded-xl border-2 ${r.primary ? "border-[#1a1008] bg-[#1a1008] !text-turmeric [&_*]:!text-turmeric" : "border-ink bg-turmeric-wash"}`}>
                  {r.icon}
                  {r.primary && <span className="laser" aria-hidden="true" />}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="flex items-center gap-2 text-lg font-extrabold">
                    {t(r.title)}
                    {r.tag && <span className="rounded-full border-[1.5px] border-[#1a1008] bg-[#1a1008] px-2 text-[12px] font-bold !text-turmeric">{t(r.tag)}</span>}
                  </span>
                  <span className="block text-[15px] text-ink-2">{t(r.note)}</span>
                </span>
                <IconChevron size={20} className="shrink-0" />
              </Link>
            </li>
          ))}
        </ul>
      </section>

      <section className="mt-8 lg:hidden" aria-label={t("home.heroPeople")}>
        <LabelDecodeHero />
      </section>

      <section aria-labelledby="recent-h" className="mt-8">
        <h2 id="recent-h" className="text-xl font-extrabold">{t("home.recentTitle")}</h2>
        <p className="text-[15px] text-ink-3">{t("home.recentNote")}</p>
        <RecentList />
      </section>

      <Link href="/journey" className="glass pressable mt-6 flex min-h-14 items-center justify-between gap-3 rounded-2xl px-4 font-bold">
        {t("home.journeyLink")}
        <IconChevron size={20} />
      </Link>
      <Link href="/retail" className="pressable mt-3 flex min-h-14 items-center justify-between gap-3 rounded-2xl border-2 border-dashed border-ink px-4 font-bold">
        {t("home.retailLink")}
        <IconChevron size={20} />
      </Link>

      <section className="label-rule mt-10 pt-4">
        <h2 className="text-lg font-extrabold">{t("home.fixtures")}</h2>
        <p className="mt-1 text-[15px] text-ink-3">{t("home.fixturesNote")}</p>
        <ul className="mt-3 divide-y divide-hair overflow-hidden rounded-[22px] border-2 border-ink bg-card">
          {samples.map(([href, key]) => (
            <li key={href}>
              <Link href={href} className="pressable flex min-h-14 items-center justify-between gap-3 px-4 font-bold hover:bg-paper-2">
                {t(key)}
                <IconChevron size={20} />
              </Link>
            </li>
          ))}
        </ul>
      </section>
      </div>
    </main>
  );
}
