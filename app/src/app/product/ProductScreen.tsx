"use client";
// Quick View — the main destination after any discovery route (master plan §9). Shows the product, its source and
// freshness, label-derived portion chips and the essential amounts in plain words. Every number opens to
// "How was this calculated?" (LensRowView); detail, trust and all values stay one tap away (progressive disclosure).
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { useApp, type SampleName } from "@/components/AppState";
import { ConcernLink } from "@/components/ConcernLink";
import { LabelDetails, SugarSpoons } from "@/components/LabelIntel";
import { LensRowView } from "@/components/LensRowView";
import { RahasyaConnect } from "@/components/RahasyaConnect";
import { TrustPanel } from "@/components/TrustPanel";
import { WhoIsThisFor } from "@/components/WhoIsThisFor";
import { Alert, AnimatedNumber, Button, EvidenceStamp, Expander, Header, Page, StatusPill, Toast } from "@/components/ui";
import { IconBarcode, IconCamera, IconChevron, IconExternal, IconMinus, IconPencil, IconPlus, IconSearch, IconStar, IconUsers } from "@/components/icons";
import { api, liveConfigured } from "@/lib/browser";
import { t } from "@/lib/i18n";
import { portionLabel } from "@/lib/labels";
import { lookupBarcodeClient, searchCatalogue } from "@/lib/products";
import { asProduct, catalogueToCurrent, displayName, essentialRows, quickActions, quickRows, quickSource, recentRef, type Current } from "@/lib/productView";
import { keyOf, recordRecent, setSaved, useRecents } from "@/lib/recents";
import { getSnapshot, makeSnapshot, putSnapshot } from "@/lib/snapshots";
import { isFixtureName, SAMPLE_CATALOGUE, sampleBarcodeView } from "@/fixtures";
import { freshnessOf } from "@/nutrition/freshness";
import { confirmRecord } from "@/nutrition/provenance";
import { defaultChip, portionChips, stepPortion, type PortionChip } from "@/nutrition/portion";
import type { Portion } from "@/types/nutrition";
import { checkSanity, type SanityFinding } from "@/nutrition/sanity";
import { setUserName, useUserName } from "@/products/userNames";
import { useResolvedProduct } from "@/lib/productName";
import { StatusBadge, VerificationTable } from "@/components/LabelVerification";
import { summarise } from "@/nutrition/labelVerify";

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
  /** Set when the product was opened from its saved offline copy. */
  const [fromSaved, setFromSaved] = useState<string | null>(null);

  // Reopen from Recently checked: no new photo; data comes from the DB scan, the cache/OFF, or the catalogue.
  useEffect(() => {
    if (!ready || !open) return;
    const [kind, ...rest] = open.split(":");
    const ref = rest.join(":");
    const entry = recents.find((e) => keyOf(e) === open);
    const isSample = entry?.sample ?? false;
    const ctrl = new AbortController();
    const bypass = params.get("fresh") === "1";
    const done = (c: Current, mode: SampleName | null, savedAt: string | null = null) => {
      setFromSaved(savedAt);
      // A saved product opened online refreshes its offline copy (this also back-fills products starred before
      // snapshots existed: the one-time migration of the old identifier-only list).
      if (!savedAt && entry?.saved) void putSnapshot(makeSnapshot(open, c, checkSanity(c.nutrients, c.ingredients), !!mode));
      reset(mode ? { kind: "fixture", name: mode } : { kind: "live" });
      update({ scan: c, portions: {} });
      setLoad({ k: "idle" });
      window.history.replaceState(null, "", "/product"); // no server round-trip: works offline
    };
    (async () => {
      try {
        if (kind === "sample" && isFixtureName(ref)) {
          router.replace(`/scan?fixture=${ref}`); // sample label scans are re-reviewed (confirmation is not stored)
          return;
        }
        const snap = bypass ? null : await getSnapshot(open);
        if (snap) return done(snap.current, snap.sample ? (kind === "catalogue" ? "catalogue" : "barcode") : null, snap.savedAt);
        if (kind === "barcode") {
          const v = isSample ? sampleBarcodeView(ref) : await lookupBarcodeClient(ref, ctrl.signal);
          const p = asProduct(v);
          if (p) return done(p.current, isSample ? "barcode" : null);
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
  const userName = useUserName(scan?.product.barcode);
  const ident = useResolvedProduct(scan?.product);
  const recordName = scan ? displayName(scan.product.brand, scan.product.name) : "";
  const label = ident?.label ?? "";
  const sanity = useMemo(() => (scan ? checkSanity(scan.nutrients, scan.ingredients) : null), [scan]);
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
        <p role="status" className="text-lg font-bold">{t("product.reopening")}</p>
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
        <div>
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
        <h1 className="text-2xl font-semibold">{t("product.emptyTitle")}</h1>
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
      <section className="rounded-2xl border border-line bg-surface p-4 shadow-[var(--shadow-soft)]">
        <h1 className="break-words text-[2rem] font-semibold leading-tight">{label}</h1>
        {!recordName && userName && <StatusPill tone="accent" icon={<IconPencil size={13} />}>{t("product.addedByYou")}</StatusPill>}
        {!recordName && scan.product.barcode && <NameEditor barcode={scan.product.barcode} current={userName} onSaved={(ok) => setToast(t(ok ? "product.nameSaved" : "product.saveFailed"))} />}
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
        {data.identity && data.identity.scannedBarcode && scan.product.barcode && (
          <p className="mt-2 text-[14px] text-ink-2">
            {t("identity.notMineLink")}{" "}
            <Link href="/barcode?wrong=1" className="font-bold text-primary underline">
              {t("identity.notMine")}
            </Link>
          </p>
        )}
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

      {scan.product.dataSource === "open_food_facts" && scan.product.barcode && !scan.verification && (
        <section aria-labelledby="verify-cta-h" className="mt-3 rounded-2xl border border-line bg-surface p-4">
          <h2 id="verify-cta-h" className="text-lg font-semibold">
            {t("verify.ctaTitle")}
          </h2>
          <p className="mt-1 text-[14px] text-ink-2">{t("verify.ctaBody")}</p>
          <Button
            variant="secondary"
            className="mt-2"
            onClick={() => {
              update({ verifyRef: scan });
              const code = encodeURIComponent(scan.product.barcode!);
              router.push(sample ? `/scan?fixture=clear&barcode=${code}&verify=1` : `/scan?barcode=${code}&verify=1`);
            }}
          >
            <IconCamera size={18} /> {t("verify.cta")}
          </Button>
        </section>
      )}
      {scan.verification && (
        <section aria-labelledby="verified-h" className="mt-3 rounded-2xl border border-line bg-surface p-4">
          <h2 id="verified-h" className="flex flex-wrap items-center gap-2 text-lg font-semibold">
            {t("verify.checkedTitle")} <span className="text-[14px] font-normal text-ink-2">{scan.verification.checkedAt.slice(0, 10)}</span>
          </h2>
          {(() => {
            const s = summarise(scan.verification.fields);
            return (
              <p className="mt-1 flex flex-wrap gap-2 text-[14px]">
                <StatusBadge status="VERIFIED" /> {s.verified} · <StatusBadge status="NEEDS_REVIEW" /> {s.review} · <StatusBadge status="USER_VERIFICATION_REQUIRED" /> {s.required}
              </p>
            );
          })()}
          <p className="mt-1 text-[13px] text-ink-3">{t("verify.checkedNote")}</p>
          <Expander label={t("verify.seeAll", { n: scan.verification.fields.length })} className="mt-1">
            <VerificationTable rows={scan.verification.fields} />
          </Expander>
        </section>
      )}

      {fromSaved && ref && (
        <p role="status" className="mt-3 rounded-xl border border-line bg-muted px-4 py-3 text-[15px]">
          {t(fresh.status === "stale" ? "product.savedCopyStale" : "product.savedCopy", { date: fromSaved.slice(0, 10) })}{" "}
          <Link href={`/product?open=${encodeURIComponent(keyOf(ref))}&fresh=1`} className="font-bold text-primary underline">
            {t("product.refresh")}
          </Link>
        </p>
      )}

      {sanity?.state === "suspicious" && (
        <div className="mt-3">
          <Alert>
            <p className="font-bold">{t("sanity.title")}</p>
            <ul className="mt-1 list-disc pl-5 text-[15px]">
              {sanity.findings.map((f) => (
                <li key={f.code}>{sanityLine(f)}</li>
              ))}
            </ul>
            <p className="mt-1 text-[14px] text-ink-2">{t("sanity.kept")}</p>
          </Alert>
        </div>
      )}

      {missing.length > 0 && (
        <div className="mt-3">
          <Alert tone="info">
            <p>{t("product.missing", { list: missing.map((m) => t(`nutrient.${m}`)).join(", ") })}</p>
            <Link href={scan.product.barcode ? `/scan?barcode=${encodeURIComponent(scan.product.barcode)}` : "/scan"} className="mt-1 inline-flex min-h-11 items-center gap-2 font-bold text-primary">
              <IconCamera size={18} /> {t("product.photographToFill")}
            </Link>
          </Alert>
        </div>
      )}

      {/* Portion: only choices the label supports */}
      {chips.length > 0 && (
      <section className="mt-5" aria-labelledby="portion-h">
        <h2 id="portion-h" className="text-[15px] font-bold text-ink-2">{t("product.portion")}</h2>
        <div className="mt-2 flex flex-wrap gap-2" role="radiogroup" aria-labelledby="portion-h">
          {chips.map((c) => (
            <button
              key={c.id}
              type="button"
              role="radio"
              aria-checked={chipFor(c)}
              onClick={() => setPortion(c.portion)}
              className={`pressable min-h-11 rounded-full border px-4 text-[15px] font-bold ${chipFor(c) ? "border-primary bg-primary" : "border-line-strong bg-surface text-ink hover:bg-muted"}`}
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
                className="min-h-12 w-24 rounded-xl border border-line-strong bg-surface px-3 text-center text-lg font-bold"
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
          <section className="rise mt-5 rounded-2xl bg-primary-wash p-5 text-center" aria-live="polite">
            <p className="text-[15px] font-bold text-primary-ink">
              {t(`nutrient.${hero.nutrientId}`)} · {t("family.calculated")}
            </p>
            <p className="pop-in num mt-1 text-[3.25rem] font-extrabold leading-none text-ink" key={`${hero.nutrientId}-${hero.display}`}>
              <AnimatedNumber value={hero.display} fromZero />
            </p>
            <p className="mt-2 text-[15px] text-ink-2">{t("product.inPortion", { portion: portionLabel(portion) })}</p>
            <SugarSpoons rows={rows} />
          </section>
        );
      })()}

      {/* Essential amounts, in words, each traceable */}
      <section className="mt-5 rounded-2xl border border-line bg-surface px-4 py-2 shadow-[var(--shadow-soft)]" aria-labelledby="amounts-h">
        <h2 id="amounts-h" className="pt-2 text-lg font-semibold">{chips.length > 0 ? t("product.amountsTitle", { portion: portionLabel(portion) }) : t("product.noValuesTitle")}</h2>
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
          <Link href="/choose" className="pressable flex min-h-14 items-center justify-center gap-2 rounded-xl bg-primary px-4 text-lg font-extrabold shadow-[var(--shadow-soft)] hover:bg-primary-ink">
            {t("product.compare")} <IconChevron size={18} />
          </Link>
        )}
        {actions.family && (
          <a href="#who" className="pressable flex min-h-14 items-center justify-center gap-2 rounded-xl border border-line-strong bg-surface px-4 font-bold hover:bg-muted">
            <IconUsers size={20} /> {t("product.family")}
          </a>
        )}
        {ref && (
          <Button
            variant="secondary"
            aria-pressed={saved}
            onClick={() => {
              const ok = setSaved(keyOf(ref), !saved);
              if (!ok) return setToast(t("product.saveFailed"));
              if (saved) return setToast(t("product.unsaved"));
              void putSnapshot(makeSnapshot(keyOf(ref), scan, sanity, sample)).then((kept) => setToast(t(kept ? "product.savedOffline" : "product.savedNoOffline")));
            }}
          >
            <IconStar size={20} filled={saved} /> {t(saved ? "product.savedLabel" : "product.save")}
          </Button>
        )}
      </section>

      {actions.family && chips.length > 0 && (
        <WhoIsThisFor
          records={scan.nutrients}
          productLabel={[label, scan.product.variant].filter(Boolean).join(" · ")}
          productRef={scan.scanId}
          sourceLabel={t(`product.source.${src}`)}
          sample={sample}
        />
      )}

      <LabelDetails ingredients={scan.ingredients} allergenTags={scan.allergenTags} tracesTags={scan.tracesTags} />

      {/* Progressive disclosure */}
      <Expander label={t("product.allValues")} className="mt-6" tone="panel">
        <ul>
          {rows.map((r) => (
            <LensRowView key={r.nutrientId} row={r} portion={portion} servingQty={scan.product.servingQty} servingUnit={scan.product.servingUnit} />
          ))}
        </ul>
        {external.length > 0 && (
          <div className="mt-3 border-t border-line pt-3">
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
        <Link href="/" className="inline-flex min-h-11 items-center font-bold text-primary">{t("product.checkAnother")}</Link>
      </div>
      {concern && <RahasyaConnect scan={scan} onClose={() => setConcern(false)} onPreference={() => router.push("/choose")} />}
      <Toast message={toast} onDone={() => setToast(null)} />
    </Shell>
  );
}

function Shell({ sample, children }: { sample: boolean; children: React.ReactNode }) {
  return (
    <>
      <Header sample={sample} back={{ href: "/", label: t("tabs.scan") }} />
      <Page>{children}</Page>
    </>
  );
}

/** One plain sentence per sanity finding, using only the printed values. */
function sanityLine(f: SanityFinding): string {
  return t(`sanity.${f.code}`, f.detail);
}

/** "Name not in record" → the user can add their own name for this barcode (on this device, labelled). */
function NameEditor({ barcode, current, onSaved }: { barcode: string; current: string | null; onSaved: (ok: boolean) => void }) {
  const [open, setOpen] = useState(false);
  const [value, setValue] = useState(current ?? "");
  if (!open)
    return (
      <button type="button" onClick={() => setOpen(true)} className="pressable mt-1 inline-flex min-h-11 items-center gap-1.5 font-bold text-primary">
        <IconPencil size={16} /> {t(current ? "product.editName" : "product.addName")}
      </button>
    );
  return (
    <form
      className="mt-2 flex flex-wrap gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        onSaved(setUserName(barcode, value));
        setOpen(false);
      }}
    >
      <label className="sr-only" htmlFor="user-name">
        {t("product.addName")}
      </label>
      <input
        id="user-name"
        autoFocus
        maxLength={80}
        value={value}
        onChange={(e) => setValue(e.target.value)}
        className="min-h-12 min-w-0 flex-1 rounded-xl border border-line-strong bg-surface px-3 text-lg"
        placeholder={t("product.namePlaceholder")}
      />
      <Button type="submit">{t("product.saveName")}</Button>
      <p className="w-full text-[14px] text-ink-3">{t("product.nameNote")}</p>
    </form>
  );
}

function FindLinks() {
  const cls = "pressable flex min-h-12 items-center gap-2 rounded-xl border border-line bg-surface px-4 font-bold";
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
