"use client";
import { Card, Header, Page } from "@/components/ui";
import { t, tList } from "@/lib/i18n";

// About and sources: where data comes from, what RAHASYA never claims, and what stays on the device.
export default function AboutPage() {
  const sections = ["sources", "never", "privacy"] as const;
  return (
    <>
      <Header sample={false} back={{ href: "/more", label: t("tabs.more") }} />
      <Page>
        <h1 className="text-[2rem] font-semibold leading-tight">{t("about.title")}</h1>
        <p className="mt-1 text-ink-2">{t("about.lead")}</p>
        <div className="mt-5 space-y-3">
          {sections.map((s) => (
            <Card key={s} as="section">
              <h2 id={s} className="scroll-mt-20 text-lg font-semibold">
                {t(`about.${s}.title`)}
              </h2>
              <ul className="mt-2 list-disc space-y-1 pl-5 text-[15px] text-ink-2">
                {tList(`about.${s}.items`).map((x) => (
                  <li key={x}>{x}</li>
                ))}
              </ul>
            </Card>
          ))}
          <Card as="section">
            <h2 id="open-food-facts" className="scroll-mt-20 text-lg font-semibold">
              {t("about.offTitle")}
            </h2>
            <p className="mt-2 text-[15px] text-ink-2">
              {t("about.offBody")}{" "}
              <a className="font-bold text-primary underline" href="https://world.openfoodfacts.org" target="_blank" rel="noopener noreferrer">
                openfoodfacts.org
              </a>
            </p>
            <p className="mt-2 text-[15px] text-ink-2">{t("about.communityBody")}</p>
          </Card>
        </div>
        <p className="mt-8 text-[13px] text-ink-3">{t("about.photos")}</p>
      </Page>
    </>
  );
}
