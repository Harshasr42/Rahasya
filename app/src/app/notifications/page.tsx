"use client";
import Link from "next/link";
import { Header, Page, ScreenLoader, Sym } from "@/components/ui";
import { SK } from "@/components/stitchKit";
import { t } from "@/lib/i18n";
import { useReminders } from "@/lib/reminders";

export default function NotificationsPage() {
  const { ready, list } = useReminders();
  return (
    <>
      <Header title={t("p5.bell")} sub={t("p5.bellSub")} back={{ href: "/", label: t("tabs.home") }} />
      {!ready ? (
        <ScreenLoader />
      ) : (
        <Page>
          {list.length === 0 ? (
            <article className={`${SK.card} flex flex-col items-center text-center gap-gutter-sm`}>
              <span className="w-12 h-12 rounded-full bg-success-container text-on-success-container flex items-center justify-center">
                <Sym name="check_circle" className="text-[26px]" />
              </span>
              <h2 className="font-headline text-title-md text-on-surface">{t("p5.remEmpty")}</h2>
              <p className="font-body text-body-sm text-on-surface-variant">{t("p5.remEmptyBody")}</p>
            </article>
          ) : (
            <ul className="flex flex-col gap-gutter-md">
              {list.map((r) => (
                <li key={r.id}>
                  <Link href={r.href} className="bg-surface-container-lowest border border-outline-variant rounded-lg p-gutter-md hover:border-sage-green active:scale-[0.99] transition-colors duration-state-change flex items-center gap-gutter-md">
                    <span className="w-11 h-11 rounded-full bg-primary-container text-on-primary-container flex items-center justify-center shrink-0">
                      <Sym name={r.icon} className="text-[22px]" />
                    </span>
                    <span className="flex-1 min-w-0">
                      <span className="block font-headline text-title-md text-on-surface">{t(r.title, r.titleVars)}</span>
                      <span className="block font-body text-body-sm text-on-surface-variant">{t(r.body, r.bodyVars)}</span>
                    </span>
                    <Sym name="chevron_right" className="text-on-surface-variant text-[20px] shrink-0" />
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </Page>
      )}
    </>
  );
}
