"use client";
// Add Food's "Scanned" and "Search food" tabs. Both only CHOOSE a product record; neither logs anything.
import Link from "next/link";
import { useEffect, useState } from "react";
import { Sym } from "@/components/ui";
import { SK } from "@/components/stitchKit";
import { useApp } from "@/components/AppState";
import { t } from "@/lib/i18n";
import { sourceLabel } from "@/lib/labels";
import { keyOf, useRecents } from "@/lib/recents";
import { getSnapshot } from "@/lib/snapshots";
import { searchCatalogue, searchExternal } from "@/lib/products";
import { resolveBarcode } from "@/lib/nutrition-resolver/client";
import { catalogueToCurrent, displayName, type Current } from "@/lib/productView";
import type { ProductCandidate } from "@/contracts/candidate";
import type { CatalogueProduct } from "@/types/catalogue";

export const nameOf = (c: Current) => [displayName(c.product.brand, c.product.name), c.product.variant].filter(Boolean).join(" · ") || t("p4.unnamedFood");

type Props = { chosen: Current | null; choose: (c: Current) => void };

function Choice({ on, title, sub, onClick }: { on: boolean; title: string; sub: string; onClick: () => void }) {
  return (
    <button type="button" role="radio" aria-checked={on} onClick={onClick} className={`text-left rounded-xl border p-gutter-md flex items-center justify-between gap-gutter-sm ${on ? "bg-primary-container border-primary" : "bg-surface-container-lowest border-outline-variant"}`}>
      <span className="min-w-0">
        <span className="block font-headline text-title-md text-on-surface break-words">{title}</span>
        <span className="block font-body text-body-sm text-on-surface-variant">{sub}</span>
      </span>
      <Sym name={on ? "radio_button_checked" : "radio_button_unchecked"} className={`text-[22px] shrink-0 ${on ? "text-primary" : "text-on-surface-variant"}`} />
    </button>
  );
}

/** Products already on this device: the one in hand, then saved calculations. Others open on Calculate Portion. */
export function ScannedPanel({ chosen, choose }: Props) {
  const { data } = useApp();
  const recents = useRecents();
  const [stored, setStored] = useState<{ key: string; current: Current }[]>([]);
  useEffect(() => {
    let live = true;
    void Promise.all(recents.map(async (r) => ({ key: keyOf(r), snap: await getSnapshot(keyOf(r)) }))).then((all) => {
      if (live) setStored(all.flatMap((x) => (x.snap && !x.snap.sample ? [{ key: x.key, current: x.snap.current }] : [])));
    });
    return () => void (live = false);
  }, [recents]);

  const current = data.scan?.nutrients.length ? data.scan : null;
  const list = [...(current ? [current] : []), ...stored.map((x) => x.current).filter((c) => c.scanId !== current?.scanId)];
  const others = recents.filter((r) => !r.sample && !stored.some((x) => x.key === keyOf(r)) && !list.some((c) => c.scanId.endsWith(r.ref))).slice(0, 4);
  return (
    <div className="flex flex-col gap-gutter-sm" role="radiogroup" aria-label={t("stitch.addFood.tabScanned")}>
      {list.map((c) => (
        <Choice key={c.scanId} on={chosen?.scanId === c.scanId} title={nameOf(c)} sub={c.nutrients[0] ? sourceLabel(c.nutrients[0].source) : ""} onClick={() => choose(c)} />
      ))}
      {others.map((r) => (
        <Link key={keyOf(r)} href={`/product?open=${encodeURIComponent(keyOf(r))}`} className="rounded-xl border border-outline-variant bg-surface-container-lowest p-gutter-md flex items-center justify-between gap-gutter-sm">
          <span className="min-w-0">
            <span className="block font-headline text-title-md text-on-surface break-words">{r.label}</span>
            <span className="block font-body text-body-sm text-on-surface-variant">{t("p4.openToLog")}</span>
          </span>
          <Sym name="chevron_right" className="text-[20px] text-on-surface-variant shrink-0" />
        </Link>
      ))}
      {list.length === 0 && others.length === 0 && (
        <p className="font-body text-body-sm text-on-surface-variant">
          {t("p4.nothingScanned")} <Link href="/scan" className="text-primary font-label underline">{t("tabs.scan")}</Link>
        </p>
      )}
    </div>
  );
}

interface Results {
  busy: boolean;
  message: string | null;
  products: CatalogueProduct[];
  candidates: ProductCandidate[];
  searched: string;
  /** A barcode without usable nutrition: the next step is its label photo. */
  label?: string;
}

export function SearchPanel({ chosen, choose }: Props) {
  const [q, setQ] = useState("");
  const [state, setState] = useState<Results>({ busy: false, message: null, products: [], candidates: [], searched: "" });
  const [picked, setPicked] = useState<Current[]>([]);
  const take = (c: Current) => {
    setPicked((p) => [c, ...p.filter((x) => x.scanId !== c.scanId)]);
    choose(c);
  };

  async function byCode(code: string) {
    setState((x) => ({ ...x, busy: true, message: null, label: undefined }));
    const v = await resolveBarcode(code);
    const found = v.k === "product" && v.current.nutrients.some((n) => n.declaredValue !== null);
    if (found) take(v.current);
    setState((x) => ({ ...x, busy: false, label: found || v.k === "check_barcode" ? undefined : code, message: found ? null : v.k === "error" ? t(v.message) : t(v.k === "confirm" ? "p4.checkProduct" : v.k === "check_barcode" ? "barcode.badCheckDigit" : "p4.needsLabel") }));
  }
  async function search() {
    const query = q.trim().slice(0, 80);
    if (query.length < 2) return;
    setState({ busy: true, message: null, products: [], candidates: [], searched: query });
    const r = await searchCatalogue({ q: query });
    if (r.ok && r.barcode) return byCode(r.barcode);
    setState({ busy: false, searched: query, candidates: [], products: r.ok ? r.products.slice(0, 5) : [], message: r.ok ? (r.products.length ? null : t("p4.noResults")) : t(r.message) });
  }
  async function more() {
    setState((x) => ({ ...x, busy: true, message: null }));
    const r = await searchExternal(state.searched);
    setState((x) => ({ ...x, busy: false, candidates: r.ok ? r.candidates.filter((c) => c.barcode).slice(0, 5) : [], message: r.ok ? (r.candidates.length ? null : t("p4.noResults")) : t(r.message) }));
  }

  return (
    <div className="flex flex-col gap-gutter-sm">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void search();
        }}
        className="relative flex items-center gap-gutter-sm"
      >
        <Sym name="search" className="text-[20px] text-on-surface-variant absolute left-3 pointer-events-none" />
        <input type="search" value={q} onChange={(e) => setQ(e.target.value)} aria-label={t("p4.searchPlaceholder")} placeholder={t("p4.searchPlaceholder")} className="w-full min-w-0 pl-10 pr-4 py-gutter-sm rounded-xl bg-surface-container-lowest border border-outline-variant font-body text-body-md text-on-surface placeholder:text-on-surface-variant focus:border-primary" />
        <button type="submit" disabled={state.busy || q.trim().length < 2} className={`${SK.pillPrimary} shrink-0`}>{t("p4.search")}</button>
      </form>
      {state.busy && <p role="status" className="font-body text-body-sm text-on-surface-variant">{t("p4.searching")}</p>}
      {state.message && <p role="status" className="font-body text-body-sm text-on-surface-variant">{state.message}</p>}
      {state.label && (
        <Link href={`/barcode?code=${encodeURIComponent(state.label)}`} className={`${SK.pillPrimary} self-start`}>
          {t("p4.openLabel")}
        </Link>
      )}
      <div className="flex flex-col gap-gutter-sm" role="radiogroup" aria-label={t("stitch.addFood.tabSearch")}>
        {picked.map((c) => (
          <Choice key={c.scanId} on={chosen?.scanId === c.scanId} title={nameOf(c)} sub={c.nutrients[0] ? sourceLabel(c.nutrients[0].source) : t("p4.noNutrition")} onClick={() => choose(c)} />
        ))}
        {state.products
          .filter((p) => !picked.some((c) => c.scanId === catalogueToCurrent(p).scanId))
          .map((p) => (
            <Choice key={p.id} on={false} title={[displayName(p.brand, p.name), p.variant].filter(Boolean).join(" · ")} sub={t("p4.fromCatalogue")} onClick={() => take(catalogueToCurrent(p))} />
          ))}
        {state.candidates.map((c) => (
          <Choice key={c.sourceId} on={false} title={[c.brand, c.name].filter(Boolean).join(" ") || c.barcode!} sub={[c.packText, c.barcode, t("p4.fromCommunity")].filter(Boolean).join(" · ")} onClick={() => void byCode(c.barcode!)} />
        ))}
      </div>
      {state.searched && !state.busy && (
        <button type="button" className={`${SK.pillOutline} self-start`} onClick={() => void more()}>{t("p4.searchMore")}</button>
      )}
    </div>
  );
}
