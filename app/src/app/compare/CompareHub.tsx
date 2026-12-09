"use client";
// Compare tab. (1) Alternatives for the product you're looking at. (2) Compare two products you choose (A/B): each
// slot is filled from the current product, a barcode scan or a search; results come from compareTwo (same basis only,
// one sentence per nutrient, missing → can't compare, no overall winner).
import Link from "next/link";
import { PhotoBanner } from "@/components/PhotoBanner";
import { useRouter } from "next/navigation";
import { useApp, type CurrentProduct } from "@/components/AppState";
import { Alert, Button, EmptyState, Header, Page, Sym } from "@/components/ui";
import { IconBarcode, IconChevron, IconClose, IconCompare, IconSearch } from "@/components/icons";
import { t } from "@/lib/i18n";
import { quickActions } from "@/lib/productView";
import { labelOf } from "@/lib/productName";
import { ComparisonView } from "@/components/ComparisonView";
import { sideFromScan } from "@/saved/build";
import { SK } from "@/components/stitchKit";

const nameOf = (c: CurrentProduct) => labelOf(c.product);
export function CompareHub() {
  const { data, update, ready } = useApp();
  const router = useRouter();
  if (!ready) return null;
  const scan = data.scan;
  const sample = data.mode?.kind === "fixture";
  const can = scan ? quickActions(scan, sample).compare : false;
  const { a, b } = data.compare;

  // A comparison chosen in Choose Better belongs to the product on screen; one opened from Saved stands on its own.
  const chosen = data.comparison;
  if (chosen && !data.pickingSlot && (chosen.from === "saved" || chosen.snapshot.original.ref === (scan?.product.barcode ?? scan?.scanId))) {
    const back = chosen.from === "saved" ? { href: "/saved", label: t("compare3.backSaved") } : { href: "/choose", label: t("stitch.productComparison.backChooseBtn") };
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
            <Link href={back.href} className={SK.secondary}>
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
  const setSlot = (slot: "a" | "b", v: CurrentProduct | null) => update((d) => ({ compare: { ...d.compare, [slot]: v } }));

  return (
    <>
      <Header sample={sample} />
      <Page>
        <PhotoBanner src="/photos/compare-jars.jpg" />
        <h1 className="text-[2rem] font-semibold leading-tight">{t("compareHub.title")}</h1>
        <p className="mt-1 text-ink-2">{t("compareHub.lead")}</p>

        {/* 1. Alternatives for the current product */}
        <div className="mt-5">
          {scan && can ? (
            <Link href="/choose" className="pressable flex min-h-20 items-center gap-4 rounded-2xl bg-primary px-5 py-4 shadow-[var(--shadow-lift)] hover:bg-primary-ink">
              <span className="grid size-12 shrink-0 place-items-center rounded-xl bg-on-primary/10">
                <IconCompare size={26} />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block break-words text-lg font-extrabold">{t("compareHub.alternativesFor", { name: nameOf(scan) })}</span>
                <span className="block text-[15px] text-on-primary">{t("compareHub.alternativesNote")}</span>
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

        {/* 2. Compare two products */}
        <section aria-labelledby="ab-h" className="mt-8">
          <h2 id="ab-h" className="text-lg font-semibold">
            {t("ab.title")}
          </h2>
          <p className="text-[14px] text-ink-3">{t("ab.lead")}</p>
          <div className="mt-3 grid gap-3 sm:grid-cols-2">
            {(["a", "b"] as const).map((slot) => {
              const v = data.compare[slot];
              return (
                <div key={slot} className="rounded-2xl border border-line bg-surface p-4 shadow-[var(--shadow-soft)]">
                  <p className="text-[13px] font-bold text-ink-3">{t(`ab.slot_${slot}`)}</p>
                  {v ? (
                    <>
                      <p className="mt-1 break-words text-lg font-extrabold">{nameOf(v)}</p>
                      <p className="text-[14px] text-ink-3">{[v.product.variant, t(`ab.src.${v.product.dataSource ?? "photo"}`)].filter(Boolean).join(" · ")}</p>
                      <div className="mt-2 flex flex-wrap gap-1">
                        <Button variant="ghost" className="-ml-2 min-h-11" onClick={() => pick(slot, "barcode")}>
                          {t("ab.replace")}
                        </Button>
                        <Button variant="ghost" className="min-h-11 text-ink-2" onClick={() => setSlot(slot, null)} aria-label={t("ab.remove", { name: nameOf(v) })}>
                          <IconClose size={16} /> {t("ab.removeShort")}
                        </Button>
                      </div>
                    </>
                  ) : (
                    <div className="mt-2 grid gap-2">
                      {scan && (slot === "a" ? b?.scanId : a?.scanId) !== scan.scanId && (
                        <Button variant="secondary" className="justify-start text-left" onClick={() => setSlot(slot, scan)}>
                          <span className="min-w-0 truncate">{t("ab.useCurrent", { name: nameOf(scan) })}</span>
                        </Button>
                      )}
                      <Button variant="secondary" className="justify-start" onClick={() => pick(slot, "barcode")}>
                        <IconBarcode size={18} /> {t("ab.scan")}
                      </Button>
                      <Button variant="secondary" className="justify-start" onClick={() => pick(slot, "search")}>
                        <IconSearch size={18} /> {t("ab.search")}
                      </Button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
          {a && b && <AbResult a={a} b={b} sample={sample} />}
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
  if (a.scanId === b.scanId)
    return (
      <div className="mt-4">
        <Alert tone="info">{t("ab.same")}</Alert>
      </div>
    );
  return (
    <div className="mt-4 flex flex-col gap-section">
      <ComparisonView snapshot={{ v: 1, sample: false, goal: data.goal, portion: { value: "100", unit }, original, alternative }} embedded sample={sample} />
    </div>
  );
}
