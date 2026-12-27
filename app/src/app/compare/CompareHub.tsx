"use client";
// Compare. (1) Two products you choose (A/B): each slot is filled from the current product, a barcode, a search or a
// recent check; results come from compareTwo (same basis only, one sentence per nutrient, missing → can't compare, no
// overall winner). (2) Alternatives for the product you're looking at.
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useApp, type CurrentProduct } from "@/components/AppState";
import { useEffect, useMemo } from "react";
import { recordComparison } from "@/lib/compareHistory";
import { RecentComparisons } from "@/components/RecentComparisons";
import { track } from "@/lib/usage";
import { Alert, Header, Page, Sym, ScreenLoader } from "@/components/ui";
import { keyOf, useRecents } from "@/lib/recents";
import { t } from "@/lib/i18n";
import { mayKeepCopy, quickActions } from "@/lib/productView";
import { labelOf } from "@/lib/productName";
import { ComparisonView } from "@/components/ComparisonView";
import { sideFromScan } from "@/saved/build";
import { SK } from "@/components/stitchKit";

const nameOf = (c: CurrentProduct) => labelOf(c.product);
export function CompareHub() {
  const { data, update, ready } = useApp();
  const router = useRouter();
  const recents = useRecents();
  // Arriving here with a pick still open means the user came back without picking: stop picking, so a later unrelated
  // scan doesn't land in a compare slot. Runs on arrival only (also when Next re-shows a kept page), never when a pick
  // starts here, since its dependencies don't change then.
  useEffect(() => {
    if (ready) update((d) => (d.pickingSlot ? { pickingSlot: null } : {}));
  }, [ready, update]);
  if (!ready) return <ScreenLoader />;
  const scan = data.scan;
  const sample = data.mode?.kind === "fixture";
  const can = scan ? quickActions(scan, sample).compare : false;
  const { a, b } = data.compare;

  // A comparison chosen in Choose Better belongs to the product on screen; one opened from Saved stands on its own.
  const chosen = data.comparison;
  if (chosen && !data.pickingSlot && (chosen.from === "saved" || chosen.from === "history" || chosen.snapshot.original.ref === (scan?.product.barcode ?? scan?.scanId))) {
    const back = chosen.from === "saved" ? { href: "/saved", label: t("compare3.backSaved") } : chosen.from === "history" ? { href: "/compare", label: t("cmpHistory.back") } : { href: "/choose", label: t("stitch.productComparison.backChooseBtn") };
    return (
      <>
        <Header title={t("stitch.productComparison.headerTitle")} sub={t("stitch.productComparison.headerSub")} back={back} />
        <Page pad={184}>
          <ComparisonView snapshot={chosen.snapshot} sample={sample} />
          <div className={SK.actions}>
            <Link href="/scan" onClick={() => update({ comparison: null })} className={SK.secondary}>
              <Sym name="qr_code_scanner" className="text-[20px]" />
              {t("stitch.productComparison.compareAnotherBtn")}
            </Link>
            <Link href={back.href} onClick={() => chosen.from === "history" && update({ comparison: null })} className={SK.secondary}>
              {back.label}
            </Link>
          </div>
        </Page>
      </>
    );
  }

  const pick = (slot: "a" | "b", how: "barcode" | "search") => {
    update({ pickingSlot: slot });
    router.push(how === "barcode" ? (sample ? "/barcode?fixture=barcode" : "/barcode") : sample ? "/search?fixture=catalogue" : "/search");
  };
  // A product checked before reopens on the product screen, which hands it to this slot and comes back here.
  const pickRecent = (slot: "a" | "b", key: string) => {
    update({ pickingSlot: slot });
    router.push(`/product?open=${encodeURIComponent(key)}`);
  };
  const setSlot = (slot: "a" | "b", v: CurrentProduct | null) => update((d) => ({ compare: { ...d.compare, [slot]: v } }));
  const option = "w-full min-h-12 inline-flex items-center gap-gutter-sm px-gutter-md rounded-lg bg-surface-container-lowest border border-outline-variant text-left font-label text-label-md text-on-surface hover:border-primary active:scale-[0.99] transition-colors duration-state-change";

  return (
    <>
      <Header title={t("compareHub.title")} sub={t("p5.cmp.sub")} back={scan && (a?.scanId === scan.scanId || b?.scanId === scan.scanId) ? { href: "/product", label: t("scan.product") } : { href: "/", label: t("tabs.home") }} />
      <Page>
        {/* 1. Two products side by side: the main job of this screen */}
        <section aria-labelledby="ab-h" className={SK.section}>
          <h2 id="ab-h" className={SK.h2}>{t("ab.title")}</h2>
          <p className="font-body text-body-sm text-on-surface-variant">{t(a && b ? "p5.cmp.both" : a || b ? "p5.cmp.one" : "p5.cmp.none")}</p>
          <div className="grid gap-gutter-sm sm:grid-cols-2">
            {(["a", "b"] as const).map((slot) => {
              const v = data.compare[slot];
              const other = slot === "a" ? b : a;
              const recentsFor = recents.filter((r) => !r.sample || sample).filter((r) => !other || !other.scanId.endsWith(r.ref)).slice(0, 3);
              return (
                <div key={slot} className={`rounded-xl p-gutter-md flex flex-col gap-gutter-sm ${v ? "bg-primary-container/50 border border-outline-variant/60" : "bg-surface border border-dashed border-outline-variant"}`}>
                  <p className="flex items-center gap-gutter-xs font-label text-label-md text-on-surface-variant">
                    <span className="w-6 h-6 rounded-full bg-primary text-on-primary flex items-center justify-center font-label text-label-sm">{slot.toUpperCase()}</span>
                    <span>{t(`ab.slot_${slot}`)}</span>
                  </p>
                  {v ? (
                    <>
                      <p className="font-headline text-title-md text-on-surface break-words">{nameOf(v)}</p>
                      <p className="font-body text-body-sm text-on-surface-variant">{[v.product.variant, t(`ab.src.${v.product.dataSource ?? "photo"}`)].filter(Boolean).join(" · ")}</p>
                      <div className="flex flex-wrap gap-gutter-xs">
                        <button type="button" className={SK.pillOutline} onClick={() => pick(slot, "barcode")}>
                          {t("ab.replace")}
                        </button>
                        <button type="button" className={`${SK.pillOutline} inline-flex items-center gap-gutter-xs`} onClick={() => setSlot(slot, null)} aria-label={t("ab.remove", { name: nameOf(v) })}>
                          <Sym name="close" className="text-[16px]" /> {t("ab.removeShort")}
                        </button>
                      </div>
                    </>
                  ) : (
                    <div className="flex flex-col gap-gutter-xs">
                      {scan && other?.scanId !== scan.scanId && (
                        <button type="button" className={option} onClick={() => setSlot(slot, scan)}>
                          <Sym name="inventory_2" className="text-[20px] text-primary shrink-0" />
                          <span className="min-w-0 truncate">{t("ab.useCurrent", { name: nameOf(scan) })}</span>
                        </button>
                      )}
                      <button type="button" className={option} onClick={() => pick(slot, "barcode")}>
                        <Sym name="barcode_scanner" className="text-[20px] text-primary shrink-0" />
                        <span>{t("ab.scan")}</span>
                      </button>
                      <button type="button" className={option} onClick={() => pick(slot, "search")}>
                        <Sym name="search" className="text-[20px] text-primary shrink-0" />
                        <span>{t("ab.search")}</span>
                      </button>
                      {recentsFor.length > 0 && (
                        <>
                          <p className="pt-gutter-xs font-label text-label-sm text-on-surface-variant">{t("p5.cmp.recent")}</p>
                          {recentsFor.map((r) => (
                            <button key={keyOf(r)} type="button" className={option} onClick={() => pickRecent(slot, keyOf(r))}>
                              <Sym name="history" className="text-[20px] text-on-surface-variant shrink-0" />
                              <span className="min-w-0 truncate">{r.label}</span>
                            </button>
                          ))}
                        </>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
          {a && b && <AbResult a={a} b={b} sample={sample} />}
        </section>

        {!sample && <RecentComparisons />}

        {/* 2. Better choices for the product you're looking at */}
        <section aria-labelledby="alt-h" className={SK.section}>
          <h2 id="alt-h" className={SK.h2}>{t("p5.cmp.altTitle")}</h2>
          {scan && can ? (
            <Link href="/choose" className="flex items-center gap-gutter-md rounded-xl bg-primary text-on-primary p-gutter-md shadow-sm hover:opacity-90 active:scale-[0.99] transition-colors duration-state-change">
              <span className="w-12 h-12 rounded-full bg-on-primary/10 flex items-center justify-center shrink-0">
                <Sym name="compare_arrows" className="text-[24px]" />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block font-headline text-title-md break-words">{t("compareHub.alternativesFor", { name: nameOf(scan) })}</span>
                <span className="block font-body text-body-sm">{t("compareHub.alternativesNote")}</span>
              </span>
              <Sym name="chevron_right" className="text-[20px] shrink-0" />
            </Link>
          ) : (
            <article className={`${SK.card} flex flex-col items-start gap-gutter-sm`}>
              <h3 className="font-headline text-title-md text-on-surface">{t(scan ? "compareHub.notComparable" : "compareHub.emptyTitle")}</h3>
              <p className="font-body text-body-sm text-on-surface-variant">{t(scan ? (scan.product.barcode ? "compareHub.notComparableBarcode" : "compareHub.notComparableBody") : "compareHub.emptyBody")}</p>
              <Link href="/barcode" className={`${SK.pillPrimary} inline-flex items-center gap-gutter-xs`}>
                <Sym name="barcode_scanner" className="text-[18px]" />
                {t("home.scanBarcode")}
              </Link>
            </article>
          )}
        </section>
      </Page>
    </>
  );
}

/** Both slots filled: the same comparison view, with no winner. */
function AbResult({ a, b, sample }: { a: CurrentProduct; b: CurrentProduct; sample: boolean }) {
  const { data } = useApp();
  const original = sideFromScan(a, { name: nameOf(a), brand: a.product.brand });
  const alternative = sideFromScan(b, { name: nameOf(b), brand: b.product.brand });
  const unit = a.nutrients.some((n) => n.basis === "per_100ml") ? "ml" : "g";
  const snapshot = useMemo(() => ({ v: 1 as const, sample: false as const, goal: data.goal, portion: { value: "100", unit: unit as "g" | "ml" }, original, alternative }), [data.goal, unit, original, alternative]);
  const same = a.scanId === b.scanId;
  // A finished comparison is kept on this device (last 10) and counted, once per pair shown.
  useEffect(() => {
    if (same || sample || !mayKeepCopy({ nutrients: [...original.nutrients, ...alternative.nutrients] }) || [original, alternative].some((x) => x.source === "estimate")) return;
    void recordComparison(snapshot).then((kept) => kept && track("compare_done"));
  }, [same, sample, snapshot, original, alternative]);
  if (same)
    return (
      <div className="mt-4">
        <Alert tone="info">{t("ab.same")}</Alert>
      </div>
    );
  return (
    <div className="mt-4 flex flex-col gap-section">
      <ComparisonView snapshot={snapshot} embedded sample={sample} />
    </div>
  );
}

