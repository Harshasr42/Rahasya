"use client";
// Compare tab: one result (the product you're looking at), one sentence, one action (see alternatives).
// Two-product A/B compare arrives in Phase B; nothing here is a button without an action.
import Link from "next/link";
import { useApp } from "@/components/AppState";
import { EmptyState, Header, Page } from "@/components/ui";
import { IconChevron, IconCompare } from "@/components/icons";
import { t } from "@/lib/i18n";
import { displayName, quickActions } from "@/lib/productView";

export function CompareHub() {
  const { data, ready } = useApp();
  if (!ready) return null;
  const scan = data.scan;
  const sample = data.mode?.kind === "fixture";
  const can = scan ? quickActions(scan, sample).compare : false;
  const name = scan ? displayName(scan.product.brand, scan.product.name) || t("product.nameUnknown") : "";
  return (
    <>
      <Header sample={sample} />
      <Page>
        <h1 className="text-[1.75rem] font-extrabold leading-tight">{t("compareHub.title")}</h1>
        <p className="mt-1 text-ink-2">{t("compareHub.lead")}</p>
        <div className="mt-5">
          {scan && can ? (
            <Link href="/choose" className="pressable flex min-h-20 items-center gap-4 rounded-2xl bg-primary px-5 py-4 shadow-[var(--shadow-lift)] hover:bg-primary-ink">
              <span className="grid size-12 shrink-0 place-items-center rounded-xl bg-white/15">
                <IconCompare size={26} />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block break-words text-lg font-extrabold">{t("compareHub.alternativesFor", { name })}</span>
                <span className="block text-[15px] text-white/90">{t("compareHub.alternativesNote")}</span>
              </span>
              <IconChevron size={20} className="shrink-0" />
            </Link>
          ) : (
            <EmptyState
              icon={<IconCompare size={28} />}
              title={t(scan ? "compareHub.notComparable" : "compareHub.emptyTitle")}
              body={t(scan ? "compareHub.notComparableBody" : "compareHub.emptyBody")}
              action={
                <Link href="/barcode" className="pressable inline-flex min-h-12 items-center justify-center rounded-xl bg-primary px-5 font-bold hover:bg-primary-ink">
                  {t("home.scanBarcode")}
                </Link>
              }
            />
          )}
        </div>
        <p className="mt-5 text-[14px] text-ink-3">{t("compareHub.rules")}</p>
      </Page>
    </>
  );
}
