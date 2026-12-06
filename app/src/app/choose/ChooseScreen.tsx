"use client";
// Screen 3 — Choose Better (doc 02 §4, doc 04 §6). Original vs alternative at a comparable portion,
// advantage + trade-offs + evidence + date + allergens; one-tap save with toast. Never invents an alternative.
import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useApp } from "@/components/AppState";
import { Alert, Button, Header, Toast } from "@/components/ui";
import { VersusCard } from "@/components/VersusCard";
import { CommunityCompare } from "@/components/CommunityCompare";
import { IconBasket } from "@/components/icons";
import { api } from "@/lib/browser";
import { t } from "@/lib/i18n";
import { SAMPLE_CATALOGUE } from "@/fixtures";
import { findAlternatives, GOALS, type AlternativesResult, type Candidate, type Goal } from "@/nutrition/alternatives";
import { defaultPortion, portionToQuantity } from "@/nutrition/portion";
import type { CatalogueProduct } from "@/types/catalogue";
import type { QtyUnit } from "@/types/nutrition";
import { knownLabel } from "@/lib/productName";

type ListItem = { id: string; productId: string; label: string };

export function ChooseScreen() {
  const { data, update, ready } = useApp();
  const sample = data.mode?.kind === "fixture";
  const scan = data.scan;
  const [liveCatalogue, setCatalogue] = useState<CatalogueProduct[] | null>(null);
  // Sample mode is known only after state loads, so derive (never initialise) the sample catalogue.
  const catalogue = sample ? SAMPLE_CATALOGUE : liveCatalogue;
  const [result, setResult] = useState<AlternativesResult | null>(null);
  const [liveList, setList] = useState<ListItem[]>([]);
  const [toast, setToast] = useState<string | null>(null);
  const [error, setError] = useState(false);

  const categories = useMemo(() => [...new Set((catalogue ?? []).map((p) => p.category))].sort(), [catalogue]);
  const category = sample ? (data.category ?? "biscuits") : data.category;

  // Comparable portion: the first person's selected portion of the original, as a physical amount.
  const portion = useMemo((): { value: string; unit: QtyUnit } | null => {
    if (!scan) return null;
    const ref = scan.nutrients.find((n) => n.declaredValue !== null) ?? scan.nutrients[0];
    if (!ref) return null;
    const firstPortion = Object.values(data.portions)[0] ?? defaultPortion(scan.nutrients, 0);
    return (
      portionToQuantity(firstPortion, ref) ??
      (ref.servingQty && ref.servingUnit ? { value: ref.servingQty, unit: ref.servingUnit } : { value: "100", unit: ref.basis === "per_100ml" ? "ml" : "g" })
    );
  }, [scan, data.portions]);

  // Sample list is derived from state; the live list is fetched (async) from the server.
  const sampleItems = useMemo<ListItem[]>(
    () => data.sampleList.map((id) => ({ id, productId: id, label: SAMPLE_CATALOGUE.find((p) => p.id === id)?.name ?? id })),
    [data.sampleList],
  );
  const list = sample ? sampleItems : liveList;
  const loadList = useCallback(
    () =>
      api<{ items: { id: string; catalogue_products: { id: string; name: string; brand: string; variant: string } }[] }>("/api/list").then(
        (r) => setList(r.items.map((i) => ({ id: i.id, productId: i.catalogue_products.id, label: `${i.catalogue_products.brand} ${i.catalogue_products.name} · ${i.catalogue_products.variant}` }))),
        () => setError(true),
      ),
    [],
  );

  useEffect(() => {
    if (!ready || sample) return;
    api<{ products: CatalogueProduct[] }>("/api/catalogue")
      .then((r) => setCatalogue(r.products))
      .catch(() => setError(true));
  }, [ready, sample]);

  useEffect(() => {
    if (ready && scan && !sample) loadList();
  }, [ready, scan, sample, loadList]);

  useEffect(() => {
    if (!scan || !category || !portion) return;
    let cancelled = false;
    (async () => {
      try {
        const r = sample
          ? findAlternatives({
              original: { id: scan.scanId, name: scan.product.name, brand: scan.product.brand, variant: scan.product.variant, category, nutrients: scan.nutrients, isSample: true },
              catalogue: SAMPLE_CATALOGUE,
              goal: data.goal,
              portion,
            })
          : await api<AlternativesResult>("/api/alternatives", { method: "POST", body: JSON.stringify({ scanId: scan.scanId, category, goal: data.goal, portion }) });
        if (!cancelled) {
          setResult(r);
          setError(false);
        }
      } catch {
        if (!cancelled) setError(true);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [scan, sample, category, data.goal, portion]);

  async function save(c: Candidate) {
    try {
      if (sample) update((d) => ({ sampleList: [...new Set([...d.sampleList, c.product.id])] }));
      else await api("/api/list", { method: "POST", body: JSON.stringify({ catalogueProductId: c.product.id }) });
      setToast(t("choose.saved"));
      if (!sample) loadList();
    } catch {
      setError(true);
    }
  }
  async function remove(item: ListItem) {
    try {
      if (sample) update((d) => ({ sampleList: d.sampleList.filter((x) => x !== item.productId) }));
      else {
        await api("/api/list", { method: "DELETE", body: JSON.stringify({ id: item.id }) });
        loadList();
      }
    } catch {
      setError(true);
    }
  }

  if (ready && !scan)
    return (
      <>
        <Header sample={sample} step={3} />
        <main className="page-in mx-auto w-full max-w-md px-4 pb-[calc(var(--nav-h)+2rem)] pt-6">
          <Link href="/scan" className="underline">
            {t("nav.scan")}
          </Link>
        </main>
      </>
    );
  if (!scan) return null;

  // Barcode (Open Food Facts) products: live community comparison (sample mode replays captured real searches).
  if (scan.product.dataSource === "open_food_facts" && scan.product.barcode)
    return (
      <>
        <Header sample={sample} step={3} />
        <main className="page-in mx-auto w-full max-w-xl px-4 pb-[calc(var(--nav-h)+2rem)] pt-5 lg:max-w-6xl lg:px-8 lg:pt-14">
          <CommunityCompare
            scan={scan}
            sample={sample}
            title={<h1 className="text-[2.75rem] leading-[1.02] sm:text-5xl lg:text-[4.5rem]">{t("choose.title")}</h1>}
          />
        </main>
      </>
    );

  const portionText = portion ? `${portion.value} ${portion.unit}` : "";
  const best = result?.status === "ok" ? result.candidates[0] : null;

  return (
    <>
      <Header sample={sample} step={3} />
      <main className="page-in mx-auto w-full max-w-xl px-4 pb-[calc(var(--nav-h)+2rem)] pt-5">
        <h1 className="text-3xl font-semibold sm:text-4xl">{t("choose.title")}</h1>
        {error && (
          <div className="mt-4">
            <Alert>{t("app.errorGeneric")}</Alert>
          </div>
        )}

        <div className="mt-4 grid grid-cols-2 gap-3">
          <label className="text-[13px] font-bold uppercase tracking-[0.06em] text-ink-3">
            {t("choose.category")}
            <select
              className="mt-1 block min-h-12 w-full rounded-xl border border-line bg-surface px-2 text-base font-bold normal-case tracking-normal text-ink"
              value={category ?? ""}
              onChange={(e) => update({ category: e.target.value || null })}
            >
              <option value="">—</option>
              {categories.map((c) => (
                <option key={c}>{c}</option>
              ))}
            </select>
          </label>
          <label className="text-[13px] font-bold uppercase tracking-[0.06em] text-ink-3">
            {t("choose.goal")}
            <select
              className="mt-1 block min-h-12 w-full rounded-xl border border-line bg-surface px-2 text-base font-bold normal-case tracking-normal text-ink"
              value={data.goal}
              onChange={(e) => update({ goal: e.target.value as Goal })}
            >
              {GOALS.map((g) => (
                <option key={g} value={g}>
                  {t(`nutrient.${g}`)}
                </option>
              ))}
            </select>
          </label>
        </div>
        {portion && <p className="mt-2 text-[15px] text-ink-2">{t("choose.comparedAt", { portion: portionText })}</p>}

        {((result && !best) || (catalogue !== null && categories.length === 0)) && (
          <p role="status" className="rise mt-6 rounded-2xl border border-dashed border-line-strong bg-surface p-5 text-lg font-bold">
            {t("choose.noAlternative")}
          </p>
        )}

        {best && <VersusCard key={`${best.product.id}-${data.goal}`} best={best} portionText={portionText} scanLabel={knownLabel(scan.product) || t("choose.original")} onSave={() => save(best)} />}

        <section className="mt-8">
          <h2 className="flex items-center gap-2 text-xl font-semibold">
            <IconBasket size={22} />
            {t("list.title")}
          </h2>
          {list.length === 0 ? (
            <p className="mt-1 text-ink-3">{t("list.empty")}</p>
          ) : (
            <ul className="mt-3 divide-y divide-line rounded-2xl border border-line bg-surface">
              {list.map((i) => (
                <li key={i.id} className="rise flex items-center justify-between gap-3 px-4 py-2">
                  <span className="font-bold">{i.label}</span>
                  <Button variant="ghost" onClick={() => remove(i)}>
                    {t("list.remove")}
                  </Button>
                </li>
              ))}
            </ul>
          )}
        </section>
      </main>
      <Toast message={toast} onDone={() => setToast(null)} />
    </>
  );
}
