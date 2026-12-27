"use client";
// Quick View — the main destination after any discovery route (master plan §9). Shows the product, its source and
// freshness, label-derived portion chips and the essential amounts in plain words. Every number opens to
// "How was this calculated?" (LensRowView); detail, trust and all values stay one tap away (progressive disclosure).
import { FIXTURES_ENABLED } from "@/fixtures/gate";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { destinationAfterFind, useApp, type SampleName } from "@/components/AppState";
import { Alert, Button, Expander, Header, Page, ScreenLoader } from "@/components/ui";
import { Banner, SK } from "@/components/stitchKit";
import { IconBarcode, IconCamera, IconExternal, IconPencil, IconSearch } from "@/components/icons";
import { CalculatePortion, type Saved } from "./CalculatePortion";
import { api, liveConfigured } from "@/lib/browser";
import { t } from "@/lib/i18n";
import { searchCatalogue } from "@/lib/products";
import { resolveBarcode } from "@/lib/nutrition-resolver/client";
import { asProduct, badgeOf, catalogueToCurrent, displayName, labelConfirmed, mayKeepCopy, notThisPacket, quickActions, quickRows, quickSource, recentRef, type Current } from "@/lib/productView";
import { keyOf, recordRecent, setSaved, useRecents } from "@/lib/recents";
import { getSnapshot, makeSnapshot, putSnapshot } from "@/lib/snapshots";
import { isFixtureName, SAMPLE_CATALOGUE, sampleBarcodeView } from "@/fixtures";
import { freshnessOf } from "@/nutrition/freshness";
import { confirmRecord } from "@/nutrition/provenance";
import { defaultChip, portionChips } from "@/nutrition/portion";
import type { NutrientId, Portion } from "@/types/nutrition";
import { FIELD_OF } from "@/lib/nutrition-resolver/schema";
import { checkSanity, type SanityFinding } from "@/nutrition/sanity";
import { trustLine } from "@/trust/line";
import { ClaimCheck } from "@/components/PackDetails";
import { PackTextZ } from "@/contracts";
import { setUserName, useUserName } from "@/products/userNames";
import { useResolvedProduct } from "@/lib/productName";
import { StatusBadge, VerificationTable } from "@/components/LabelVerification";
import { summarise } from "@/nutrition/labelVerify";

const QUICK = "quick";
const NUTRIENT_OF = Object.fromEntries(Object.entries(FIELD_OF).map(([id, f]) => [f, id])) as Record<string, NutrientId>;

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
  const [nameFailed, setNameFailed] = useState(false);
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
    const done = (c: Current, mode: SampleName | null, savedAt: string | null = null, kept?: Portion) => {
      setFromSaved(savedAt);
      // A saved product opened online refreshes its offline copy (this also back-fills products starred before
      // snapshots existed: the one-time migration of the old identifier-only list).
      if (!savedAt && entry?.saved && mayKeepCopy(c)) void putSnapshot(makeSnapshot(open, c, checkSanity(c.nutrients, c.ingredients, c.pack), !!mode));
      reset(mode ? { kind: "fixture", name: mode } : { kind: "live" });
      update({ scan: c, portions: kept ? { [QUICK]: kept } : {} });
      // Opened from Compare's "Recently checked": the product goes into the slot being filled.
      if (destinationAfterFind(c, update) === "/compare") {
        router.replace("/compare");
        return;
      }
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
        if (snap && (FIXTURES_ENABLED || !snap.sample)) return done(snap.current, snap.sample ? (kind === "catalogue" ? "catalogue" : "barcode") : null, snap.savedAt, snap.portion);
        if (kind === "barcode") {
          if (isSample) {
            const p = asProduct(sampleBarcodeView(ref));
            return p ? done(p.current, "barcode") : setLoad({ k: "gone" });
          }
          const v = await resolveBarcode(ref, { signal: ctrl.signal });
          if (v.k === "product") return done(v.current, null);
          if (v.k === "error") return setLoad({ k: "error", message: v.message, retry: v.retry });
          return router.replace(`/barcode?code=${encodeURIComponent(ref)}`); // "is this yours?" or the label photo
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
          const s = await api<{ scanId: string; product: Current["product"]; nutrients: Current["nutrients"]; pack?: unknown }>(`/api/scans/${ref}`, { signal: ctrl.signal });
          const pack = PackTextZ.safeParse(s.pack); // stored packet text (0008): checked at the boundary, dropped if bad
          return done({ scanId: s.scanId, product: s.product, nutrients: s.nutrients, ...(pack.success ? { pack: pack.data, ingredients: pack.data.ingredients } : {}) }, null);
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
  const sanity = useMemo(() => (scan && scan.product.dataSource !== "estimate" ? checkSanity(scan.nutrients, scan.ingredients, scan.pack) : null), [scan]);
  const trust = useMemo(() => (scan ? trustLine(scan, data.identity ?? null, sanity) : null), [scan, data.identity, sanity]);
  useEffect(() => {
    if (!scan || !ref || open) return;
    recordRecent({ ...ref, label: [label, scan.product.variant].filter(Boolean).join(" · "), checkedAt: scan.product.retrievedAt ?? scan.nutrients[0]?.capturedAt ?? null, sample, ...(data.checkingFor ? { for: data.checkingFor } : {}) });
  }, [scan, ref?.kind, ref?.ref, label, sample, open]); // eslint-disable-line react-hooks/exhaustive-deps

  const chips = useMemo(() => (scan ? portionChips(scan.nutrients) : []), [scan]);
  // No usable value at all (e.g. an identified record without nutrition) → no portion choices are offered.
  const portion = useMemo<Portion>(() => data.portions[QUICK] ?? defaultChip(chips)?.portion ?? { kind: "servings", count: "1" }, [data.portions, chips]);
  const rows = useMemo(() => (scan ? quickRows(scan.nutrients, portion) : []), [scan, portion]);

  if (!ready) return <ScreenLoader />;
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
  const srcLabel = t(`product.source.${src}`, { date: (scan.product.retrievedAt ?? "").slice(0, 10) || t("product.dateUnknown") });
  const actions = quickActions(scan, sample);
  const fresh = freshnessOf(scan.product.retrievedAt ?? scan.nutrients[0]?.capturedAt);
  const badge = sample ? null : badgeOf(src);
  const foreign = notThisPacket(scan.product);
  const info = scan.finding;
  const external = foreign ? [] : scan.nutrients.filter((n) => n.extractionState === "external_record" && n.declaredValue !== null && !["estimate", "other_pack", "web"].includes(n.source));
  // A named food (samosa) has no packet, so there is no label to ask for.
  const missing = info?.portions ? [] : info ? info.missing.map((f) => (f === "ingredients_raw" ? t("product.ingredients") : t(`nutrient.${NUTRIENT_OF[f]}`))) : (scan.missingEssentials ?? []).map((m) => t(`nutrient.${m}`));
  const labelHref = scan.product.barcode ? `/scan?barcode=${encodeURIComponent(scan.product.barcode)}` : "/scan";
  const pack = scan.product.netQty ? `${scan.product.netQty} ${scan.product.netUnit ?? ""}`.trim() : null;
  // OFF often uses the pack size as the "variant" text; don't print it twice.
  const showVariant = !pack || scan.product.variant?.replace(/\s/g, "") !== pack.replace(/\s/g, "");
  const setPortion = (p: Portion) => update((d) => ({ portions: { ...d.portions, [QUICK]: p } }));
  const fromLabel = scan.nutrients.some((n) => n.source === "package_photo" || n.source === "user_entry");
  const confirmed = scan.nutrients.some((n) => n.source === "package_photo") && labelConfirmed(scan.nutrients);

  /** "Save Calculation": the saved-product snapshot (IndexedDB) with the chosen portion. Logs nothing. */
  async function saveCalculation(): Promise<Saved> {
    if (!scan) return "failed";
    let target = ref;
    if (!target && scan.scanId.startsWith("local:")) {
      target = { kind: "local", ref: scan.scanId.slice(6) };
      recordRecent({ ...target, label, checkedAt: null, sample }); // listed under Saved from here on
    }
    if (!target || !setSaved(keyOf(target), true)) return "failed";
    if (!mayKeepCopy(scan)) return "no_copy";
    return (await putSnapshot(makeSnapshot(keyOf(target), scan, sanity, sample, new Date(), portion))) ? "saved" : "failed";
  }

  const variantLine = [showVariant && scan.product.variant, pack].filter(Boolean).join(" · ");
  const cardExtra = (
    <>
      {badge && !confirmed && <p className="font-body text-body-sm text-on-surface-variant">{srcLabel}</p>}
      {info?.fromPack && (
        <p className="font-body text-body-sm text-on-surface">
          <b>{t("product.fromPack", { pack: info.fromPack })}</b> {t("product.fromPackNote")}
        </p>
      )}
      {variantLine && <p className="font-body text-body-sm text-on-surface-variant">{variantLine}</p>}
      {fresh.status !== "not_checked" && src === "open_food_facts" && (
        <p className="font-body text-label-sm text-on-surface-variant">
          {t("product.retrieved", { date: fresh.checkedAt.slice(0, 10) })}
          {fresh.status === "stale" && ` · ${t("product.stale")}`}
        </p>
      )}
      {!recordName && userName && <p className="font-label text-label-sm text-primary">{t("product.addedByYou")}</p>}
      {!recordName && scan.product.barcode && <NameEditor barcode={scan.product.barcode} current={userName} onSaved={(ok) => setNameFailed(!ok)} />}
      {data.identity?.scannedBarcode && scan.product.barcode && (
        <p className="font-body text-body-sm text-on-surface-variant">
          {t("identity.notMineLink")}{" "}
          <Link href="/barcode?wrong=1" className="font-label text-primary underline">
            {t("identity.notMine")}
          </Link>
        </p>
      )}
    </>
  );

  const notices = (
    <>
      {src === "estimate" && scan.nutrients.length > 0 && (
        <Banner tone="primary" icon="info" title={t("product.estimateTitle")}>
          <p>{t("product.estimateBody")}</p>
        </Banner>
      )}
      {!!info?.links.length && (
        <section aria-labelledby="links-h" className={`${SK.card} flex flex-col gap-gutter-xs`}>
          <h2 id="links-h" className="font-headline text-title-md text-on-surface">
            {t("product.linksTitle")}
          </h2>
          <ul>
            {info.links.map((l) => (
              <li key={l.url}>
                <a className="inline-flex min-h-11 items-center gap-1 break-words font-label text-primary underline" href={l.url} target="_blank" rel="noopener noreferrer">
                  {l.title || l.url} <IconExternal size={12} />
                </a>
              </li>
            ))}
          </ul>
        </section>
      )}
      {nameFailed && <Banner tone="error" icon="error" title={t("product.saveFailed")} />}
      {src === "open_food_facts" && (
        <Banner tone="warning" icon="public" title={t("stitchx.communityNote")}>
          <p>
            {t("lookup.attribution")}{" "}
            {scan.product.sourceRef && (
              <a className="inline-flex items-center gap-0.5 underline" href={scan.product.sourceRef} target="_blank" rel="noopener noreferrer">
                {t("product.viewRecord")} <IconExternal size={12} />
              </a>
            )}
          </p>
        </Banner>
      )}
      {scan.product.dataSource === "open_food_facts" && scan.product.barcode && !scan.verification && (
        <section aria-labelledby="verify-cta-h" className={`${SK.card} flex flex-col gap-gutter-sm`}>
          <h2 id="verify-cta-h" className="font-headline text-title-md text-on-surface">
            {t("verify.ctaTitle")}
          </h2>
          <p className="font-body text-body-sm text-on-surface-variant">{t("verify.ctaBody")}</p>
          <button
            type="button"
            className={SK.secondary}
            onClick={() => {
              update({ verifyRef: scan });
              const code = encodeURIComponent(scan.product.barcode!);
              router.push(sample ? `/scan?fixture=clear&barcode=${code}&verify=1` : `/scan?barcode=${code}&verify=1`);
            }}
          >
            <IconCamera size={18} /> {t("verify.cta")}
          </button>
        </section>
      )}
      {external.length > 0 && (
        <section className={`${SK.card} flex flex-col gap-gutter-sm`}>
          <p className="font-body text-body-sm text-on-surface-variant">{t("product.matchPackHelp")}</p>
          <button
            type="button"
            className={`${SK.pillOutline} self-start`}
            onClick={() => update((d) => (d.scan ? { scan: { ...d.scan, nutrients: d.scan.nutrients.map((n) => (n.extractionState === "external_record" ? confirmRecord(n) : n)) } } : {}))}
          >
            {t("product.matchPack")}
          </button>
        </section>
      )}
      {scan.verification && (
        <section aria-labelledby="verified-h" className={`${SK.card} flex flex-col gap-gutter-xs`}>
          <h2 id="verified-h" className="font-headline text-title-md text-on-surface">
            {t("verify.checkedTitle")} <span className="font-body text-body-sm text-on-surface-variant">{scan.verification.checkedAt.slice(0, 10)}</span>
          </h2>
          {(() => {
            const v = summarise(scan.verification.fields);
            return (
              <p className="flex flex-wrap gap-2 font-body text-body-sm">
                <StatusBadge status="VERIFIED" /> {v.verified} · <StatusBadge status="NEEDS_REVIEW" /> {v.review} · <StatusBadge status="USER_VERIFICATION_REQUIRED" /> {v.required}
              </p>
            );
          })()}
          <p className="font-body text-body-sm text-on-surface-variant">{t("verify.checkedNote")}</p>
          <Expander label={t("verify.seeAll", { n: scan.verification.fields.length })}>
            <VerificationTable rows={scan.verification.fields} />
          </Expander>
        </section>
      )}
      {fromSaved && ref && (
        <p role="status" className="rounded-xl border border-outline-variant bg-surface-container-low p-gutter-md font-body text-body-sm">
          {t(fresh.status === "stale" ? "product.savedCopyStale" : "product.savedCopy", { date: fromSaved.slice(0, 10) })}{" "}
          <Link href={`/product?open=${encodeURIComponent(keyOf(ref))}&fresh=1`} className="font-label text-primary underline">
            {t("product.refresh")}
          </Link>
        </p>
      )}
      {sanity?.state === "suspicious" && (
        <Banner tone="error" icon="error" title={t("sanity.title")}>
          <ul className="list-disc pl-gutter-lg">
            {sanity.findings.map((f) => (
              <li key={f.code}>{sanityLine(f)}</li>
            ))}
          </ul>
          <p>{t("sanity.kept")}</p>
        </Banner>
      )}
      <ClaimCheck scan={scan} />
      {missing.length > 0 && (
        <Banner
          tone="primary"
          icon="info"
          title={t("product.missing", { list: missing.join(", ") })}
          actions={
            <>
              <Link href={labelHref} className={SK.pillOutline}>
                {t("product.photographToFill")}
              </Link>
              {info?.retry && scan.product.barcode && (
                <Link href={`/product?open=${encodeURIComponent(`barcode:${scan.product.barcode}`)}&fresh=1`} className={SK.pillOutline}>
                  {t("product.askAgain")}
                </Link>
              )}
            </>
          }
        />
      )}
      {!sample && (badge === "label" || scan.product.dataSource === "community") && (
        <Link href={labelHref} className={SK.textLink}>
          {t("product.retakeLabel")}
        </Link>
      )}
    </>
  );

  return (
    <Shell sample={sample}>
      <CalculatePortion
        scan={scan}
        title={label}
        brand={scan.product.brand}
        status={{ confirmed, text: confirmed ? t("stitch.calculatePortion.statusConfirmed") : badge ? t(`product.badge.${badge}`) : srcLabel }}
        chips={chips}
        portion={portion}
        rows={chips.length ? rows : []}
        setPortion={setPortion}
        productLabel={[label, scan.product.variant].filter(Boolean).join(" · ")}
        sourceName={srcLabel}
        sample={sample}
        onSave={saveCalculation}
        backLink={fromLabel ? { href: "/scan?review=1", label: t("stitch.calculatePortion.backDetailsBtn") } : actions.compare ? { href: "/choose", label: t("stitchx.chooseBetter") } : null}
        cardExtra={cardExtra}
        notices={notices}
        sanity={sanity}
        trust={trust}
      />
    </Shell>
  );
}

function Shell({ sample, children }: { sample: boolean; children: React.ReactNode }) {
  return (
    <>
      <Header sample={sample} title={t("stitch.calculatePortion.headerTitle")} sub={t("stitch.calculatePortion.headerSub")} back={{ href: "/", label: t("tabs.home") }} />
      <Page pad={184}>{children}</Page>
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
