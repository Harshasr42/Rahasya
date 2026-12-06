"use client";
import Link from "next/link";
import { RecentList } from "@/components/RecentList";
import { EmptyState, Header, Page } from "@/components/ui";
import { IconBookmark } from "@/components/icons";
import { t } from "@/lib/i18n";

// Saved tab: products you starred, then everything you checked recently. Both live on this device only.
// (Phase B moves these to full IndexedDB snapshots that open offline.)
export default function SavedPage() {
  return (
    <>
      <Header sample={false} />
      <Page>
        <h1 className="text-[1.75rem] font-extrabold leading-tight">{t("savedHub.title")}</h1>
        <p className="mt-1 text-ink-2">{t("savedHub.lead")}</p>
        <section aria-labelledby="saved-h" className="mt-5">
          <h2 id="saved-h" className="text-lg font-extrabold">
            {t("savedHub.starred")}
          </h2>
          <RecentList
            only="saved"
            empty={
              <div className="mt-2">
                <EmptyState icon={<IconBookmark size={26} />} title={t("savedHub.emptyTitle")} body={t("savedHub.emptyBody")} />
              </div>
            }
          />
        </section>
        <section aria-labelledby="history-h" className="mt-8">
          <h2 id="history-h" className="text-lg font-extrabold">
            {t("savedHub.history")}
          </h2>
          <RecentList />
        </section>
        <p className="mt-6 text-[14px] text-ink-3">
          {t("savedHub.device")}{" "}
          <Link href="/about#privacy" className="font-bold text-primary">
            {t("savedHub.privacyLink")}
          </Link>
        </p>
      </Page>
    </>
  );
}
