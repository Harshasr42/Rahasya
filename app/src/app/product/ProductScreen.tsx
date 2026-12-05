"use client";
// Quick View — the main destination after any discovery route (master plan §9). Shows the product, its source and
// freshness, label-derived portion chips and the essential amounts in plain words. Every number opens to
// "How was this calculated?" (LensRowView); detail, trust and all values stay one tap away (progressive disclosure).
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { useApp, type SampleName } from "@/components/AppState";
import { ConcernLink } from "@/components/ConcernLink";
import { LensRowView } from "@/components/LensRowView";
import { RahasyaConnect } from "@/components/RahasyaConnect";
import { TrustPanel } from "@/components/TrustPanel";
import { Alert, AnimatedNumber, Button, EvidenceStamp, Expander, Header, Toast } from "@/components/ui";
import { IconBarcode, IconCamera, IconChevron, IconExternal, IconMinus, IconPlus, IconSearch, IconStar, IconUsers } from "@/components/icons";
import { api, liveConfigured } from "@/lib/browser";
import { t } from "@/lib/i18n";
import { portionLabel } from "@/lib/labels";
import { lookupBarcodeClient, searchCatalogue } from "@/lib/products";
import { catalogueToCurrent, essentialRows, quickActions, quickRows, quickSource, recentRef, type Current } from "@/lib/productView";
import { keyOf, recordRecent, setSaved, useRecents } from "@/lib/recents";
import { isFixtureName, SAMPLE_CATALOGUE, sampleBarcodeView } from "@/fixtures";
import { freshnessOf } from "@/nutrition/freshness";
import { confirmRecord } from "@/nutrition/provenance";
import { defaultChip, portionChips, stepPortion, type PortionChip } from "@/nutrition/portion";
import type { Portion } from "@/types/nutrition";

const QUICK = "quick";

type Load = { k: "idle" } | { k: "loading" } | { k: "error"; message: string; retry: boolean } | { k: "gone" };

export function ProductScreen() {
  const params = useSearchParams();
  const router = useRouter();
  const { data, update, reset, ready } = useApp();
  const sampleName = data.mode?.kind === "fixture" ? data.mode.name : null;
  const sample = sampleName !== null;
  const scan = data.scan;
  const open = params.get("open"); // "<kind>:<ref>" from Recently checked
  const [load, setLoad] = useState<Load>(open ? { k: "loading" } : { k: "idle" });
  const [attempt, setAttempt] = useState(0);
  const [toast, setToast] = useState<string | null>(null);
  const [concern, setConcern] = useState(false);
  const recents = useRecents();

  // Reopen from Recently checked: no new photo; data comes from the DB scan, the cache/OFF, or the catalogue.
  useEffect(() => {
    if (!ready || !open) return;
    const [kind, ...rest] = open.split(":");
    const ref = rest.join(":");
    const entry = recents.find((e) => keyOf(e) === open);
    const isSample = entry?.sample ?? false;
    const ctrl = new AbortController();
    const done = (c: Current, mode: SampleName | null) => {
      reset(mode ? { kind: "fixture", name: mode } : { kind: "live" });
      update({ scan: c, portions: {} });
      setLoad({ k: "idle" });
      router.replace("/product");
    };
    (async () => {
      try {
        if (kind === "sample" && isFixtureName(ref)) {
          router.replace(`/scan?fixture=${ref}`); // sample label scans are re-reviewed (confirmation is not stored)
          return;
        }
        if (kind === "barcode") {
          const v = isSample ? sampleBarcodeView(ref) : await lookupBarcodeClient(ref, ctrl.signal);
          if (v.k === "product") return done(v.current, isSample ? "barcode" : null);
          if (v.k === "error") return setLoad({ k: "error", message: v.message, retry: v.retry });
          return setLoad({ k: "gone" });
        }
        if (kind === "catalogue") {
          if (isSample) {
            const p = SAMPLE_CATALOGUE.find((x) => x.id === ref);
            return p ? done(catalogueToCurrent(p), "catalogue") : setLoad({ k: "gone" });
          }
          const r = await searchCatalogue({ id: ref }, ctrl.signal);
          if (!r.ok) return setLoad({ k: "error", message: r.message, retry: true });
          return r.products[0] ? done(catalogueToCurrent(r.products[0]), null) : setLoad({ k: "gone" });
        }
        if (kind === "scan" && liveConfigured()) {
          const s = await api<{ scanId: string; product: Current["product"]; nutrients: Current["nutrients"] }>(`/api/scans/${ref}`, { signal: ctrl.signal });
          return done({ scanId: s.scanId, product: s.product, nutrients: s.nutrients }, null);
        }
        setLoad({ k: "gone" });
      } catch (e) {
        if ((e as Error).name === "AbortError") return;
        const status = (e as { status?: number }).status;
        setLoad(status === 404 ? { k: "gone" } : { k: "error", message: status === 0 ? "app.offline" : "app.errorGeneric", retry: true });
      }
    })();
    return () => ctrl.abort();
    // `recents` is read once per attempt; re-running on every store change would refetch needlessly.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, open, attempt]);

  // Remember what was opened (identifiers only) so it can be reopened in one tap.
  const ref = scan ? recentRef(scan, sampleName) : null;
  const label = scan ? [scan.product.brand, scan.product.name].filter(Boolean).join(" ") || t(scan.product.dataSource === "open_food_facts" ? "product.nameUnknown" : "scan.productNotOnPhoto") : "";
  useEffect(() => {
    if (!scan || !ref || open) return;
    recordRecent({ ...ref, label: [label, scan.product.variant].filter(Boolean).join(" · "), checkedAt: scan.product.retrievedAt ?? scan.nutrients[0]?.capturedAt ?? null, sample });
  }, [scan, ref?.kind, ref?.ref, label, sample, open]); // eslint-disable-line react-hooks/exhaustive-deps

  const chips = useMemo(() => (scan ? portionChips(scan.nutrients) : []), [scan]);
  // No usable value at all (e.g. an identified record without nutrition) → no portion choices are offered.
  const portion = useMemo<Portion>(() => data.portions[QUICK] ?? defaultChip(chips)?.portion ?? { kind: "servings", count: "1" }, [data.portions, chips]);
  const rows = useMemo(() => (scan ? quickRows(scan.nutrients, portion) : []), [scan, portion]);
  const essentials = essentialRows(rows);

  if (!ready) return null;
  if (load.k === "loading")
    return (
      <Shell sample={sample}>
        <p role="status" className="mt-6 text-lg font-bold">{t("product.reopening")}</p>
        <div className="mt-4 space-y-2" aria-hidden="true">
          {[0, 1, 2].map((i) => (
            <div key={i} className="skeleton h-14 rounded-xl" />
          ))}
        </div>
      </Shell>
    );
  if (load.k === "error" || load.k === "gone")
    return (
      <Shell sample={sample}>
        <div className="mt-6">
          <Alert>{t(load.k === "gone" ? "product.gone" : load.message)}</Alert>
        </div>
        <div className="mt-4 grid gap-2">
          {load.k === "error" && load.retry && (
            <Button onClick={() => (setLoad({ k: "loading" }), setAttempt((a) => a + 1))}>{t("scan.retry")}</Button>
          )}
          <FindLinks />
        </div>
      </Shell>
    );
  if (!scan)
    return (
      <Shell sample={sample}>
        <h1 className="mt-6 text-2xl font-extrabold">{t("product.emptyTitle")}</h1>
        <p className="mt-1 text-ink-2">{t("product.emptyBody")}</p>
        <div className="mt-4 grid gap-2">
          <FindLinks />
        </div>
      </Shell>
    );

  const src = quickSource(scan, sample);
  const actions = quickActions(scan, sample);
  const fresh = freshnessOf(scan.product.retrievedAt ?? scan.nutrients[0]?.capturedAt);
  const saved = ref ? (recents.find((e) => keyOf(e) === keyOf(ref))?.saved ?? false) : false;
  const external = scan.nutrients.filter((n) => n.extractionState === "external_record" && n.declaredValue !== null);
  const missing = scan.missingEssentials ?? [];
  const pack = scan.product.netQty ? `${scan.product.netQty} ${scan.product.netUnit ?? ""}`.trim() : null;
  // OFF often uses the pack size as the "variant" text; don't print it twice.
  const showVariant = !pack || scan.product.variant?.replace(/\s/g, "") !== pack.replace(/\s/g, "");
  const chipFor = (c: PortionChip) => JSON.stringify(c.portion) === JSON.stringify(portion) || (c.id === "custom" && portion.kind === "quantity" && !chips.some((x) => x.id !== "custom" && JSON.stringify(x.portion) === JSON.stringify(portion)));
  const setPortion = (p: Portion) => update((d) => ({ portions: { ...d.portions, [QUICK]: p } }));

  return (
    <Shell sample={sample}>
      {/* Product + where the numbers come from */}
      <section className="mt-5 rounded-[22px] border-2 border-ink bg-card p-4">
        <h1 className="text-[1.75rem] font-extrabold leading-tight">{label}</h1>
        <p className="mt-0.5 text-ink-2">
          {[showVariant && scan.product.variant, pack].filter(Boolean).join(" · ") || t("product.variantUnknown")}
        </p>
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <EvidenceStamp label={t(`product.source.${src}`)} />
          <span className="text-[14px] text-ink-2">
            {fresh.status === "not_checked"
              ? t("product.notChecked")
              : t(src === "open_food_facts" ? "product.retrieved" : "product.checked", { date: fresh.checkedAt.slice(0, 10) })}
            {fresh.status === "stale" && ` · ${t("product.stale")}`}
          </span>
        </div>
        {src === "open_food_facts" && (
          <p className="mt-2 text-[13px] text-ink-3">
            {t("lookup.attribution")}{" "}
            {scan.product.sourceRef && (
              <a className="inline-flex items-center gap-0.5 underline" href={scan.product.sourceRef} target="_blank" rel="noopener noreferrer">
                {t("product.viewRecord")} <IconExternal size={12} />
              </a>
            )}
          </p>
        )}
      </section>

      {missing.length > 0 && (
        <div className="mt-3">
          <Alert>
            <p>{t("product.missing", { list: missing.map((m) => t(`nutrient.${m}`)).join(", ") })}</p>
            <Link href="/scan" className="mt-2 inline-flex min-h-11 items-center gap-2 font-bold underline decoration-turmeric decoration-2">
              <IconCamera size={18} /> {t("product.photographToFill")}
            </Link>
          </Alert>
        </div>
      )}

      {/* Portion: only choices the label supports */}
      {chips.length > 0 && (
      <section className="mt-5" aria-labelledby="portion-h">
        <h2 id="portion-h" className="text-[13px] font-bold uppercase tracking-[0.06em] text-ink-3">{t("product.portion")}</h2>
        <div className="mt-2 flex flex-wrap gap-2" role="radiogroup" aria-labelledby="portion-h">
          {chips.map((c) => (
            <button
              key={c.id}
              type="button"
              role="radio"
              aria-checked={chipFor(c)}
              onClick={() => setPortion(c.portion)}
              className={`pressable min-h-11 rounded-full border-2 px-4 text-[15px] font-bold ${chipFor(c) ? "border-ink bg-ink text-paper" : "border-ink bg-card text-ink"}`}
            >
              {t(`product.chip.${c.id}`)}
              {c.amount && c.id !== "custom" && <span className="font-normal"> · {c.amount.value} {c.amount.unit}</span>}
              {c.estimate && <span className="font-normal"> · {t("product.estimate")}</span>}
            </button>
          ))}
        </div>
        {portion.kind === "quantity" && (
          <div className="mt-3 flex items-center gap-2">
            <Button variant="secondary" aria-label={t("product.less")} onClick={() => setPortion(stepPortion(portion, -1))}>
              <IconMinus size={18} />
            </Button>
            <label className="flex items-center gap-2 font-bold">
              <span className="sr-only">{t("product.customAmount")}</span>
              <input
                inputMode="decimal"
                className="min-h-12 w-24 rounded-xl border-2 border-ink bg-card px-3 text-center text-lg font-bold"
                value={portion.value}
                onChange={(e) => /^\d{0,5}(\.\d{0,2})?$/.test(e.target.value) && setPortion({ ...portion, value: e.target.value || "0" })}
              />
              {portion.unit}
            </label>
            <Button variant="secondary" aria-label={t("product.more")} onClick={() => setPortion(stepPortion(portion, 1))}>
              <IconPlus size={18} />
            </Button>
          </div>
        )}
        <p className="mt-2 text-[14px] text-ink-2">{t("product.hypothetical")}</p>
      </section>
      )}

      {/* The answer, big: the first calculable essential for this portion (same engine output as the rows below) */}
      {(() => {
        const hero = essentials.find((r) => r.kind === "calculated" && r.nutrientId === "total_sugars") ?? essentials.find((r) => r.kind === "calculated");
        if (!hero || chips.length === 0) return null;
        return (
          <section className="rise mt-5 overflow-hidden rounded-[26px] border-2 border-turmeric/60 bg-card p-5 text-center shadow-[0_0_60px_-20px_rgb(245_165_36/0.55)]" aria-live="polite">
            <p className="text-[13px] font-bold uppercase tracking-[0.12em] text-ink-3">
              {t(`nutrient.${hero.nutrientId}`)} · {t("family.calculated")}
            </p>
            <p className="pop-in num glow-text mt-1 text-[3.6rem] font-extrabold leading-none text-turmeric-deep" key={`${hero.nutrientId}-${hero.display}`}>
              <AnimatedNumber value={hero.display} fromZero />
            </p>
            <p className="mt-2 text-[15px] text-ink-2">{t("product.inPortion", { portion: portionLabel(portion) })}</p>
          </section>
        );
      })()}

      {/* Essential amounts, in words, each traceable */}
      <section className="mt-5 rounded-[22px] border-2 border-ink bg-card px-4 py-2" aria-labelledby="amounts-h">
        <h2 id="amounts-h" className="pt-2 text-lg font-extrabold">{chips.length > 0 ? t("product.amountsTitle", { portion: portionLabel(portion) }) : t("product.noValuesTitle")}</h2>
        <ul className="stagger">
          {essentials.map((r) => (
            <LensRowView key={r.nutrientId} row={r} portion={portion} servingQty={scan.product.servingQty} servingUnit={scan.product.servingUnit} />
          ))}
        </ul>
        {essentials.length === 0 && <p className="py-3 text-ink-2">{t("product.noEssentials")}</p>}
      </section>

      {/* Actions */}
      <section className="mt-5 grid gap-2 sm:grid-cols-2">
        {actions.compare && (
          <Link href="/choose" className="pressable flex min-h-14 items-center justify-center gap-2 rounded-xl border-2 border-ink bg-turmeric px-4 text-lg font-extrabold">
            {t("product.compare")} <IconChevron size={18} />
          </Link>
        )}
        {actions.family && (
          <Link href="/family" className="pressable flex min-h-14 items-center justify-center gap-2 rounded-xl border-2 border-ink bg-card px-4 font-bold">
            <IconUsers size={20} /> {t("product.family")}
          </Link>
        )}
        {ref && (
          <Button
            variant="secondary"
            aria-pressed={saved}
            onClick={() => {
              const ok = setSaved(keyOf(ref), !saved);
              setToast(ok ? t(saved ? "product.unsaved" : "product.saved") : t("product.saveFailed"));
            }}
          >
            <IconStar size={20} filled={saved} /> {t(saved ? "product.savedLabel" : "product.save")}
          </Button>
        )}
      </section>

      {/* Progressive disclosure */}
      <Expander label={t("product.allValues")} className="mt-6" tone="panel">
        <ul>
          {rows.map((r) => (
            <LensRowView key={r.nutrientId} row={r} portion={portion} servingQty={scan.product.servingQty} servingUnit={scan.product.servingUnit} />
          ))}
        </ul>
        {external.length > 0 && (
          <div className="mt-3 border-t border-hair pt-3">
            <p className="text-[15px]">{t("product.matchPackHelp")}</p>
            <Button
              variant="secondary"
              className="mt-2"
              onClick={() => {
                update((d) => (d.scan ? { scan: { ...d.scan, nutrients: d.scan.nutrients.map((n) => (n.extractionState === "external_record" ? confirmRecord(n) : n)) } } : {}));
                setToast(t("product.matchedPack"));
              }}
            >
              {t("product.matchPack")}
            </Button>
          </div>
        )}
      </Expander>
      <TrustPanel product={scan.product} nutrients={scan.nutrients} sample={sample} capturedAt={scan.product.retrievedAt ?? scan.nutrients[0]?.capturedAt ?? null} />
      {actions.concern && <ConcernLink onOpenPanel={() => setConcern(true)} />}

      <div className="mt-6 flex flex-wrap gap-x-4">
        <Link href="/" className="inline-flex min-h-11 items-center font-bold underline decoration-turmeric decoration-2">{t("product.checkAnother")}</Link>
      </div>
      {concern && <RahasyaConnect scan={scan} onClose={() => setConcern(false)} onPreference={() => router.push("/choose")} />}
      <Toast message={toast} onDone={() => setToast(null)} />
    </Shell>
  );
}

function Shell({ sample, children }: { sample: boolean; children: React.ReactNode }) {
  return (
    <>
      <Header sample={sample} step={2} />
      <main className="page-in mx-auto w-full max-w-xl px-4 pb-16 pt-2">{children}</main>
    </>
  );
}

function FindLinks() {
  const cls = "pressable flex min-h-12 items-center gap-2 rounded-xl border-2 border-ink bg-card px-4 font-bold";
  return (
    <>
      <Link href="/barcode" className={cls}>
        <IconBarcode size={20} /> {t("home.scanBarcode")}
      </Link>
      <Link href="/scan" className={cls}>
        <IconCamera size={20} /> {t("home.photoLabel")}
      </Link>
      <Link href="/search" className={cls}>
        <IconSearch size={20} /> {t("home.search")}
      </Link>
    </>
  );
}
