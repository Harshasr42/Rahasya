"use client";
// Compare tab. (1) Alternatives for the product you're looking at. (2) Compare two products you choose (A/B): each
// slot is filled from the current product, a barcode scan or a search; results come from compareTwo (same basis only,
// one sentence per nutrient, missing → can't compare, no overall winner).
import Link from "next/link";
import { PhotoBanner } from "@/components/PhotoBanner";
import { useRouter } from "next/navigation";
import { useApp, type CurrentProduct } from "@/components/AppState";
import { Alert, Button, EmptyState, Header, Page, StatusPill } from "@/components/ui";
import { IconBarcode, IconChevron, IconClose, IconCompare, IconSearch } from "@/components/icons";
import { t } from "@/lib/i18n";
import { displayName, quickActions } from "@/lib/productView";
import { compareTwo, type CompareSide } from "@/nutrition/compareTwo";

const nameOf = (c: CurrentProduct) => displayName(c.product.brand, c.product.name) || t("product.nameUnknown");
const toSide = (c: CurrentProduct): CompareSide => ({
  label: nameOf(c),
  nutrients: c.nutrients,
  categories: c.product.categoryTags?.length ? c.product.categoryTags : c.product.category ? [c.product.category] : [],
  ingredients: c.ingredients ?? null,
  allergens: null, // allergen tags are not carried with every source yet: differences are only shown when both declare
});

export function CompareHub() {
  const { data, update, ready } = useApp();
  const router = useRouter();
  if (!ready) return null;
  const scan = data.scan;
  const sample = data.mode?.kind === "fixture";
  const can = scan ? quickActions(scan, sample).compare : false;
  const { a, b } = data.compare;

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
          {a && b && <AbResult a={a} b={b} />}
        </section>
      </Page>
    </>
  );
}

function AbResult({ a, b }: { a: CurrentProduct; b: CurrentProduct }) {
  const r = compareTwo(toSide(a), toSide(b), a.scanId === b.scanId);
  const A = nameOf(a);
  const B = nameOf(b);
  if (r.status === "same_product")
    return (
      <div className="mt-4">
        <Alert tone="info">{t("ab.same")}</Alert>
      </div>
    );
  if (r.status === "incompatible_basis")
    return (
      <div className="mt-4">
        <Alert tone="info">{t("ab.basis", { a: r.aUnit ? `100 ${r.aUnit}` : t("ab.noBasis"), b: r.bUnit ? `100 ${r.bUnit}` : t("ab.noBasis") })}</Alert>
      </div>
    );
  return (
    <section aria-label={t("ab.resultTitle")} className="rise mt-4 rounded-2xl border border-line bg-surface p-4 shadow-[var(--shadow-soft)]">
      <h3 className="text-lg font-extrabold">{t("ab.resultTitle")}</h3>
      <p className="text-[14px] text-ink-3">{t("ab.per100", { unit: r.unit })}</p>
      {r.category === "different" && (
        <div className="mt-2">
          <Alert tone="info">{t("ab.differentCategory")}</Alert>
        </div>
      )}
      {r.suspicious.length > 0 && (
        <div className="mt-2">
          <Alert>{t("ab.suspicious", { name: r.suspicious.map((s) => (s === "a" ? A : B)).join(", ") })}</Alert>
        </div>
      )}
      <table className="mt-3 w-full table-fixed text-[15px]">
        <thead>
          <tr className="border-b border-line text-left text-[13px] text-ink-3">
            <th scope="col" className="w-[36%] py-2 font-bold">
              <span className="sr-only">{t("fam.nutrient")}</span>
            </th>
            <th scope="col" className="py-2 text-right font-bold">
              <span className="line-clamp-2 [overflow-wrap:anywhere]">{A}</span>
            </th>
            <th scope="col" className="py-2 pl-3 text-right font-bold">
              <span className="line-clamp-2 [overflow-wrap:anywhere]">{B}</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {r.rows.map((row) => (
            <tr key={row.nutrientId} className="border-b border-line last:border-0">
              <th scope="row" className="py-2 text-left font-bold [overflow-wrap:anywhere]">
                {t(`nutrient.${row.nutrientId}`)}
              </th>
              {row.k === "both" ? (
                <>
                  <td className="num py-2 text-right font-bold">{row.a}</td>
                  <td className="num py-2 pl-3 text-right font-bold">{row.b}</td>
                </>
              ) : (
                <td colSpan={2} className="py-2 text-right text-[14px] text-ink-3">
                  {t("ab.cantCompare", { which: row.missingOn === "both" ? t("ab.both") : row.missingOn === "a" ? A : B })}
                </td>
              )}
            </tr>
          ))}
        </tbody>
      </table>
      <ul className="mt-3 list-disc space-y-1 pl-5 text-[15px] text-ink-2">
        {r.rows
          .filter((x): x is Extract<typeof x, { k: "both" }> => x.k === "both")
          .map((x) => (
            <li key={x.nutrientId}>
              {x.same ? t("ab.sentenceSame", { nutrient: t(`nutrient.${x.nutrientId}`).toLowerCase(), value: x.a }) : t("ab.sentence", { nutrient: t(`nutrient.${x.nutrientId}`).toLowerCase(), A, a: x.a, B, b: x.b })}
            </li>
          ))}
      </ul>
      {r.allergens.known ? (
        (r.allergens.onlyA.length > 0 || r.allergens.onlyB.length > 0) && <p className="mt-2 text-[15px]">{t("ab.allergenDiff", { A, a: r.allergens.onlyA.join(", ") || "—", B, b: r.allergens.onlyB.join(", ") || "—" })}</p>
      ) : (
        <p className="mt-2 text-[14px] text-ink-3">{t("ab.allergensUnknown")}</p>
      )}
      <div className="mt-3">
        <StatusPill wrap>{t("ab.noWinner")}</StatusPill>
      </div>
    </section>
  );
}
