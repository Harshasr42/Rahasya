"use client";
// Search RAHASYA's checked catalogue (master plan §8). Debounced, catalogue-only (no Open Food Facts per keystroke).
// Results are grouped by product; the user picks the exact variant / pack, so values are never mixed across variants.
// When nothing matches, barcode and photo are one tap away. The same panel sits inline on Scan Food (Stitch, owner
// decision G3: results, variants and not-found recovery below the search field; no extra screen).
import { fixtureParam } from "@/fixtures/gate";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { destinationAfterFind, useApp } from "@/components/AppState";
import { Header, Page, Sym, ScreenLoader } from "@/components/ui";
import { Banner, SK } from "@/components/stitchKit";
import { CandidateCard } from "@/components/IdentityCandidates";
import { ManualIdentityForm } from "@/components/ManualIdentityForm";
import { buildManualHandoff } from "@/products/handoff";
import { buildRecovery } from "@/products/recovery";
import type { ManualIdentity } from "@/contracts/candidate";
import { buildSearchEntry, normalizeQuery } from "@/contracts";
import { t } from "@/lib/i18n";
import { recordPick, searchCatalogue, searchExternal, type SearchMatch } from "@/lib/products";
import { parseQuery } from "@/products/search";
import type { ProductCandidate } from "@/contracts/candidate";
import { catalogueToCurrent, displayName, groupVariants, searchLocal, type ProductGroup } from "@/lib/productView";
import { SAMPLE_CATALOGUE } from "@/fixtures";
import type { CatalogueProduct } from "@/types/catalogue";

/** Every result is tagged with the (normalised) query it answers, so a slow answer can never show under a newer query. */
type Res =
  | { k: "idle" }
  | { k: "loading" }
  | { k: "done"; products: CatalogueProduct[]; hasMore: boolean; matches?: SearchMatch[] }
  | { k: "error"; message: string; retry: boolean };
type Remote = { for: string; res: Exclude<Res, { k: "idle" }> };
/** "Search more sources": one explicit request per press, tagged with the query it answers. */
type Ext = { for: string; res: { k: "loading" } | { k: "done"; candidates: ProductCandidate[] } | { k: "error"; message: string; retry: boolean } };
const DEBOUNCE_MS = 300;

/** `/search` keeps its own page; Scan Food embeds the same panel under "Or find a product manually". */
export function SearchScreen() {
  const slot = useApp().data.pickingSlot; // picking a product for a compare slot
  return (
    <>
      <Header
        title={t("search.title")}
        sub={t("search.scope")}
        back={slot ? { href: "/compare", label: t("compareHub.title") } : { href: "/scan", label: t("tabs.scan") }}
        note={slot ? t("p5.cmp.picking", { slot: slot.toUpperCase() }) : undefined}
      />
      <Page>
        <SearchPanel />
      </Page>
    </>
  );
}

export function SearchPanel({ heading }: { heading?: string }) {
  const params = useSearchParams();
  const router = useRouter();
  const { data, update, reset, ready } = useApp();
  const sample = fixtureParam(params) === "catalogue";
  const q = data.searchDraft;
  const nq = normalizeQuery(q);
  const pq = useMemo(() => parseQuery(nq), [nq]);
  /** Only a name-like query is searched; a barcode goes to barcode discovery, a bare pack size needs a name. */
  const searchable = pq.kind === "text" && pq.tokens.length > 0;
  const [ext, setExt] = useState<Ext | null>(null);
  const extCtrl = useRef<AbortController | null>(null);
  const [manualOpen, setManualOpen] = useState(false);
  const [remote, setRemote] = useState<Remote | null>(null);
  const [open, setOpen] = useState<ProductGroup | null>(null);
  const [chooseError, setChooseError] = useState(false);
  const [emptyTry, setEmptyTry] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const ctrl = useRef<AbortController | null>(null);

  /** One request at a time: starting a search cancels the one in flight. */
  const run = useCallback((query: string) => {
    ctrl.current?.abort();
    const c = new AbortController();
    ctrl.current = c;
    setRemote({ for: query, res: { k: "loading" } });
    searchCatalogue({ q: query }, c.signal)
      .then((r) => setRemote({ for: query, res: r.ok ? { k: "done", products: r.products, hasMore: r.hasMore, matches: r.matches } : { k: "error", message: r.message, retry: r.retry } }))
      .catch(() => undefined); // cancelled by a newer query or by leaving
  }, []);

  // Live mode asks the server after a short pause; sample mode searches the sample catalogue locally.
  useEffect(() => {
    if (sample || !searchable) return;
    const h = window.setTimeout(() => run(nq), DEBOUNCE_MS);
    return () => {
      window.clearTimeout(h);
      ctrl.current?.abort();
    };
  }, [nq, searchable, sample, run]);
  useEffect(
    () => () => {
      ctrl.current?.abort();
      extCtrl.current?.abort();
    },
    [],
  );

  function runExternal() {
    extCtrl.current?.abort();
    const c = new AbortController();
    extCtrl.current = c;
    setExt({ for: nq, res: { k: "loading" } });
    searchExternal(nq, c.signal)
      .then((r) => setExt({ for: nq, res: r.ok ? { k: "done", candidates: r.candidates } : { k: "error", message: r.message, retry: r.retry } }))
      .catch(() => undefined);
  }
  const extNow = ext && ext.for === nq ? ext.res : null;
  const lookUpBarcode = (code: string) => router.push(`/barcode?code=${encodeURIComponent(code)}`);

  const sampleRes: Res = useMemo(() => (searchable ? { k: "done", products: searchLocal(SAMPLE_CATALOGUE, nq), hasMore: false } : { k: "idle" }), [nq, searchable]);
  const packNote = (id: string) => (res.k === "done" ? res.matches?.find((m) => m.id === id)?.pack === "different" : false);
  // Anything not answering the CURRENT query is not shown: until the answer arrives the screen says "searching".
  const res: Res = sample ? sampleRes : !searchable ? { k: "idle" } : remote && remote.for === nq ? remote.res : { k: "loading" };
  const groups = res.k === "done" ? groupVariants(res.products) : [];
  const fuzzyOnly = res.k === "done" && !!res.matches?.length && res.matches.every((m) => m.quality === "fuzzy");

  function choose(p: CatalogueProduct) {
    if (res.k !== "done") return;
    const entry = buildSearchEntry(nq, res.products, p, { hasMore: res.hasMore, sample });
    if (!entry) {
      setChooseError(true); // never continue with an entry that does not describe what the user saw
      return;
    }
    setChooseError(false);
    if (!sample && !p.isSample) recordPick(nq, p.id);
    reset(sample ? { kind: "fixture", name: "catalogue" } : { kind: "live" });
    const c = catalogueToCurrent(p);
    update({ scan: c, portions: {}, entry, recovery: null });
    router.push(destinationAfterFind(c, update));
  }
  /** Nothing matched: what the user searched for is kept, and they may name the product themselves. */
  const keepQuery = () => update({ recovery: buildRecovery({ reason: "no_match", query: nq }) });
  function submitManual(m: ManualIdentity) {
    const h = buildManualHandoff({ scannedBarcode: null, manual: m });
    if (!h) return;
    const recovery = buildRecovery({ reason: "no_match", query: nq });
    reset({ kind: "live" });
    update({ identity: h, recovery, searchDraft: q });
    setManualOpen(false);
    router.push("/scan");
  }
  function pickGroup(g: ProductGroup) {
    if (g.variants.length === 1) choose(g.variants[0]);
    else setOpen(g);
  }
  function clear() {
    setOpen(null);
    ctrl.current?.abort();
    update({ searchDraft: "" });
    input.current?.focus();
  }
  /** Arrow keys move between the field and the results (Tab still works too). */
  function onListKey(e: React.KeyboardEvent) {
    if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
    const items = [...(list.current?.querySelectorAll<HTMLElement>("button") ?? [])];
    const i = items.indexOf(document.activeElement as HTMLElement);
    const next = e.key === "ArrowDown" ? items[i + 1] : i <= 0 ? input.current : items[i - 1];
    if (next) {
      e.preventDefault();
      next.focus();
    }
  }

  if (!ready) return <ScreenLoader />;
  const note = "font-body text-body-sm text-on-surface-variant px-gutter-sm";
  const cardBtn =
    "w-full text-left bg-surface-container-lowest border border-outline-variant rounded-xl p-gutter-md shadow-sm flex items-center gap-gutter-md hover:border-sage-green active:scale-[0.99] transition-colors duration-state-change";
  return (
    <section aria-labelledby="search-heading" className="flex flex-col gap-gutter-sm">
      <h2 id="search-heading" className={heading ? "font-headline text-title-md text-on-surface" : "sr-only"}>
        {heading ?? t("search.title")}
      </h2>
      <form
        role="search"
        className="flex items-center gap-gutter-sm"
        onSubmit={(e) => {
          e.preventDefault(); // Enter searches at once, without waiting for the pause
          if (!q.trim()) {
            setEmptyTry(true);
            input.current?.focus();
            return;
          }
          if (pq.kind === "barcode") lookUpBarcode(pq.code);
          else if (searchable && !sample) run(nq);
        }}
      >
        <div className="relative flex-1">
          <Sym name="search" className="text-on-surface-variant text-[20px] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <label htmlFor="q" className="sr-only">
            {t("search.placeholder")}
          </label>
          <input
            ref={input}
            id="q"
            type="search"
            autoComplete="off"
            enterKeyHint="search"
            value={q}
            onChange={(e) => {
              setOpen(null);
              setChooseError(false);
              setEmptyTry(false);
              update({ searchDraft: e.target.value.slice(0, 60) });
            }}
            onKeyDown={(e) => {
              if (e.key === "ArrowDown") {
                const first = list.current?.querySelector<HTMLElement>("button");
                if (first) {
                  e.preventDefault();
                  first.focus();
                }
              }
            }}
            placeholder={t("stitch.scanFood.searchPlaceholder")}
            className={`w-full rounded-full border border-outline-variant bg-surface-container-lowest pl-10 ${q ? "pr-10" : "pr-gutter-md"} py-gutter-sm font-body text-body-md text-on-surface placeholder:text-[#6b7280] focus:border-primary focus:outline-none focus-visible:ring-2 focus-visible:ring-primary [&::-webkit-search-cancel-button]:hidden`}
          />
          {q && (
            <button type="button" onClick={clear} aria-label={t("search.clear")} className="absolute right-1 top-1/2 -translate-y-1/2 w-9 h-9 rounded-full flex items-center justify-center text-on-surface-variant hover:text-on-surface">
              <Sym name="close" className="text-[18px]" />
            </button>
          )}
        </div>
        <button type="submit" className="px-gutter-lg py-gutter-sm rounded-full bg-primary-container text-on-primary-container font-label text-label-md shrink-0 hover:bg-sage-green transition-colors duration-state-change">
          {t("stitch.scanFood.searchBtn")}
        </button>
      </form>
      {emptyTry && !q.trim() && (
        <p role="alert" className="font-label text-label-md text-error px-gutter-sm">
          {t("search.needsName")}
        </p>
      )}
      {q.trim().length === 1 && <p className={note}>{t("search.minChars")}</p>}
      {pq.kind === "text" && !pq.tokens.length && <p className={note}>{t("search.needsName")}</p>}
      {pq.kind === "bad_barcode" && (
        <p role="alert" className="font-label text-label-md text-error px-gutter-sm">
          {t(pq.reason === "bad_check_digit" ? "barcode.badCheckDigit" : "search.badBarcode")}
        </p>
      )}
      {pq.kind === "barcode" && (
        <div className={`${SK.card} flex flex-col gap-gutter-sm`}>
          <p className="font-headline text-title-md text-on-surface break-words">{t("search.looksLikeBarcode", { code: pq.code })}</p>
          <button type="button" className={SK.primary} onClick={() => lookUpBarcode(pq.code)}>
            <Sym name="barcode_scanner" className="text-[20px]" /> <span>{t("search.lookupBarcode")}</span>
          </button>
        </div>
      )}

      <div aria-live="polite" className="flex flex-col gap-gutter-sm empty:-mt-gutter-sm" ref={list} onKeyDown={onListKey}>
        {res.k === "loading" && <p className={note}>{t("search.searching")}</p>}
        {res.k === "error" && (
          <Banner tone="error" icon="error" title={t(res.message)} actions={res.retry ? <button type="button" className={SK.pillPrimary} onClick={() => run(nq)}>{t("barcode.tryAgain")}</button> : undefined} />
        )}
        {chooseError && <Banner tone="error" icon="error" title={t("search.chooseFailed")} />}

        {open ? (
          <section aria-labelledby="variant-heading" className="flex flex-col gap-gutter-sm">
            <div>
              <h3 id="variant-heading" className="font-headline text-title-md text-on-surface">
                {displayName(open.brand, open.name)}
              </h3>
              <p className="font-body text-body-sm text-on-surface-variant">{t("search.pickVariant")}</p>
            </div>
            <ul className="flex flex-col gap-gutter-sm">
              {open.variants.map((p) => (
                <li key={p.id}>
                  <button type="button" onClick={() => choose(p)} className={cardBtn}>
                    <span className="flex-1 min-w-0 font-headline text-title-md text-on-surface">{p.variant}</span>
                    <span className="flex items-center gap-gutter-xs font-body text-body-sm text-on-surface-variant tabular-nums shrink-0">
                      {packNote(p.id) && <span>{t("search.packDiffers")} · </span>}
                      {p.netQty} {p.netUnit} <Sym name="chevron_right" className="text-[18px]" />
                    </span>
                  </button>
                </li>
              ))}
            </ul>
            <button type="button" onClick={() => setOpen(null)} className="self-start font-label text-label-md text-primary hover:underline">
              {t("search.back")}
            </button>
          </section>
        ) : (
          groups.length > 0 && (
            <ul className="flex flex-col gap-gutter-sm">
              {groups.map((g) => (
                <li key={g.key}>
                  <button type="button" onClick={() => pickGroup(g)} className={cardBtn}>
                    <span className="w-10 h-10 rounded-md bg-surface-container-low flex items-center justify-center shrink-0">
                      <Sym name="inventory_2" className="text-on-surface-variant text-[20px]" />
                    </span>
                    <span className="flex-1 min-w-0">
                      <span className="block font-headline text-title-md text-on-surface">
                        {displayName(g.brand, g.name)}
                      </span>
                      <span className="block font-body text-body-sm text-on-surface-variant">
                        {g.variants.length === 1 ? `${g.variants[0].variant} · ${g.variants[0].netQty} ${g.variants[0].netUnit}` : t("search.variants", { n: g.variants.length })}
                      </span>
                    </span>
                    <Sym name="chevron_right" className="text-on-surface-variant text-[18px] shrink-0" />
                  </button>
                </li>
              ))}
            </ul>
          )
        )}

        {fuzzyOnly && !open && <p className={note}>{t("search.fuzzy")}</p>}
        {res.k === "done" && res.hasMore && !open && <p className={note}>{t("search.hasMore")}</p>}

        {res.k === "done" && groups.length === 0 && (
          <div className="rounded-xl border border-dashed border-outline bg-surface-container-lowest p-gutter-lg flex flex-col gap-gutter-sm">
            <p className="font-headline text-title-md text-on-surface">{t("search.none")}</p>
            <div className="flex flex-wrap gap-gutter-xs">
              <Link href="/barcode" onClick={keepQuery} className={`${SK.pillPrimary} inline-flex items-center gap-gutter-xs`}>
                <Sym name="barcode_scanner" className="text-[16px]" /> {t("home.scanBarcode")}
              </Link>
              <Link href="/scan" onClick={keepQuery} className={`${SK.pillOutline} inline-flex items-center gap-gutter-xs`}>
                <Sym name="photo_camera" className="text-[16px]" /> {t("home.photoLabel")}
              </Link>
            </div>
            {!sample && (
              <button type="button" onClick={() => setManualOpen(true)} className="self-start font-label text-label-md text-primary hover:underline">
                {t("recovery.manualIdentity")}
              </button>
            )}
          </div>
        )}

        {/* Wider search: an explicit action (never per keystroke). Results are candidates; choosing one runs the barcode lookup. */}
        {!sample && searchable && (res.k === "done" || res.k === "error") && !open && (
          <section aria-labelledby="ext-h" className={`${SK.card} flex flex-col gap-gutter-sm`}>
            <h3 id="ext-h" className="font-headline text-title-md text-on-surface">
              {t("search.moreTitle")}
            </h3>
            <p className="font-body text-body-sm text-on-surface-variant">{t("search.moreNote")}</p>
            {(!extNow || extNow.k === "error") && (
              <button type="button" className={`${SK.pillOutline} self-start`} onClick={runExternal}>
                {t(extNow?.k === "error" && extNow.retry ? "barcode.tryAgain" : "search.moreButton")}
              </button>
            )}
            {extNow?.k === "loading" && <p className={note}>{t("search.searching")}</p>}
            {extNow?.k === "error" && <Banner tone="error" icon="error" title={t(extNow.message)} />}
            {extNow?.k === "done" && extNow.candidates.length === 0 && <p className={note}>{t("search.moreNone")}</p>}
            {extNow?.k === "done" && extNow.candidates.length > 0 && (
              <ul className="flex flex-col gap-gutter-sm">
                {extNow.candidates.map((c) => (
                  <CandidateCard key={c.sourceId} entry={{ candidate: c }} onConfirm={c.barcode ? () => lookUpBarcode(c.barcode!) : undefined} confirmLabel={t("search.lookupThis")} />
                ))}
              </ul>
            )}
          </section>
        )}
      </div>
      {!heading && res.k === "idle" && pq.kind !== "barcode" && (
        <p className={note}>
          {t("search.tip")}{" "}
          <Link href="/barcode" className="font-label text-primary hover:underline">
            {t("home.scanBarcode")}
          </Link>
        </p>
      )}
      {manualOpen && <ManualIdentityForm code={null} initialName={nq} onSubmit={submitManual} onClose={() => setManualOpen(false)} />}
    </section>
  );
}
