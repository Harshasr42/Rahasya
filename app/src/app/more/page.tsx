"use client";
// More: every feature and setting in one list, with an icon each, so nothing is hidden.
import Link from "next/link";
import { Header, Page, Sym } from "@/components/ui";
import { LanguageSwitch } from "@/components/LanguageSwitch";
import { liveMembers, useFamily } from "@/family/store";
import { useApp } from "@/components/AppState";
import { t } from "@/lib/i18n";

type Row = { href: string; icon: string; title: string; note: string };

function Rows({ label, rows }: { label: string; rows: Row[] }) {
  return (
    <section aria-label={label} className="flex flex-col gap-gutter-sm">
      <h2 className="px-gutter-xs font-label text-label-md text-on-surface-variant">{label}</h2>
      <ul className="bg-surface-container-lowest border border-outline-variant rounded-xl overflow-hidden divide-y divide-outline-variant">
        {rows.map((r) => (
          <li key={r.href}>
            <Link href={r.href} className="flex items-center gap-gutter-md px-gutter-md py-gutter-md min-h-16 hover:bg-surface-container-low transition-colors duration-state-change">
              <span className="w-10 h-10 rounded-full bg-primary-container text-on-primary-container flex items-center justify-center shrink-0">
                <Sym name={r.icon} className="text-[20px]" />
              </span>
              <span className="flex-1 min-w-0">
                <span className="block font-headline text-title-md text-on-surface">{r.title}</span>
                <span className="block font-body text-body-sm text-on-surface-variant">{r.note}</span>
              </span>
              <Sym name="chevron_right" className="text-on-surface-variant text-[20px] shrink-0" />
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

export default function MorePage() {
  const self = liveMembers(useFamily()).find((m) => m.isSelf);
  const { data } = useApp();
  const hasProduct = !!data.scan && data.mode?.kind !== "fixture"; // Rahasya Connect reports on one product
  return (
    <>
      <Header title={t("moreHub.title")} back={{ href: "/", label: t("tabs.home") }} />
      <Page>
        <Rows
          label={t("p5.moreYou")}
          rows={[
            { href: self ? `/family/member?id=${encodeURIComponent(self.id)}` : "/family/add?self=1", icon: "person", title: t("p5.profile"), note: t("p5.profileNote") },
            { href: "/notifications", icon: "notifications", title: t("p5.bell"), note: t("p5.bellSub") },
          ]}
        />
        <Rows
          label={t("p5.moreTools")}
          rows={[
            { href: "/compare", icon: "compare_arrows", title: t("p5.f.compare"), note: t("p5.compareNote") },
            { href: "/retail", icon: "receipt_long", title: t("moreHub.retail"), note: t("moreHub.retailNote") },
            { href: hasProduct ? "/product?connect=1" : "/scan", icon: "flag", title: t("p5.f.connect"), note: t(hasProduct ? "p5.connectNote" : "moreHub.concernNote") },
          ]}
        />
        <section aria-label={t("moreHub.language")} className="bg-surface-container-lowest border border-outline-variant rounded-xl overflow-hidden">
          <LanguageSwitch />
        </section>
        <Rows
          label={t("p5.moreAbout")}
          rows={[
            { href: "/more/privacy", icon: "lock", title: t("moreHub.privacy"), note: t("moreHub.privacyNote") },
            { href: "/about", icon: "info", title: t("moreHub.about"), note: t("moreHub.aboutNote") },
          ]}
        />
      </Page>
    </>
  );
}
