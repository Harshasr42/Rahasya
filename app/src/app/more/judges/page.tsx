"use client";
// Judges' requirements: each requirement → where it is in the app → its honest status (FINAL-BUILD-PLAN context).
import Link from "next/link";
import { Header, Page, StatusPill } from "@/components/ui";
import { IconChevron } from "@/components/icons";
import { t } from "@/lib/i18n";
import en from "@/messages/en.json";

type Item = { title: string; where: string; href: string; status: string[]; note: string };
const TONE: Record<string, "accent" | "neutral"> = { live: "neutral", device: "neutral" };

export default function JudgesPage() {
  const items: Item[] = Object.values(en.judges.items);
  return (
    <>
      <Header sample={false} back={{ href: "/more", label: t("moreHub.title") }} />
      <Page>
        <h1 className="text-[1.75rem] font-extrabold leading-tight">{t("judges.title")}</h1>
        <p className="mt-1 text-ink-2">{t("judges.lead")}</p>
        <ol className="mt-5 space-y-3">
          {items.map((it) => (
            <li key={it.title} className="rounded-2xl border border-line bg-surface p-4 shadow-[var(--shadow-soft)]">
              <h2 className="text-lg font-extrabold">{it.title}</h2>
              <div className="mt-2 flex flex-wrap gap-1.5" aria-label={t("judges.status")}>
                {it.status.map((s) => (
                  <StatusPill key={s} tone={TONE[s] ?? "accent"}>
                    {t(`judges.st.${s}`)}
                  </StatusPill>
                ))}
              </div>
              <p className="mt-2 text-[15px]">
                <span className="font-bold">{t("judges.where")}: </span>
                {it.where}
              </p>
              <p className="mt-1 text-[14px] text-ink-2">{it.note}</p>
              <Link href={it.href} className="pressable mt-2 inline-flex min-h-11 items-center gap-1 font-bold text-primary-ink underline">
                {t("judges.open")} <IconChevron size={16} />
              </Link>
            </li>
          ))}
        </ol>
      </Page>
    </>
  );
}
