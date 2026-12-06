"use client";
// Search RAHASYA's checked catalogue (master plan §8). Debounced, catalogue-only (no Open Food Facts per keystroke).
// Results are grouped by product; the user picks the exact variant / pack, so values are never mixed across variants.
// When nothing matches, barcode and photo are one tap away.
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { destinationAfterFind, useApp } from "@/components/AppState";
import { Alert, Header } from "@/components/ui";
import { IconBarcode, IconCamera, IconChevron } from "@/components/icons";
import { t } from "@/lib/i18n";
import { searchCatalogue } from "@/lib/products";
import { catalogueToCurrent, groupVariants, searchLocal, type ProductGroup } from "@/lib/productView";
import { SAMPLE_CATALOGUE } from "@/fixtures";
import type { CatalogueProduct } from "@/types/catalogue";

type Res = { k: "idle" } | { k: "loading" } | { k: "done"; products: CatalogueProduct[] } | { k: "error"; message: string };

export function SearchScreen() {
  const params = useSearchParams();
  const router = useRouter();
  const { data, update, reset, ready } = useApp();
  const sample = params.get("fixture") === "catalogue";
  const q = data.searchDraft;
  const [remote, setRemote] = useState<Res>({ k: "idle" });
  const [open, setOpen] = useState<ProductGroup | null>(null);

  // Sample mode searches the sample catalogue locally; live mode asks the server (debounced 300 ms).
  const sampleRes: Res = useMemo(() => (q.trim().length < 2 ? { k: "idle" } : { k: "done", products: searchLocal(SAMPLE_CATALOGUE, q) }), [q]);
  useEffect(() => {
    if (sample || q.trim().length < 2) return;
    const ctrl = new AbortController();
    const h = window.setTimeout(() => {
      setRemote({ k: "loading" });
      searchCatalogue({ q: q.trim() }, ctrl.signal)
        .then((r) => setRemote(r.ok ? { k: "done", products: r.products } : { k: "error", message: r.message }))
        .catch(() => undefined);
    }, 300);
    return () => {
      window.clearTimeout(h);
      ctrl.abort();
    };
  }, [q, sample]);
  const res: Res = sample ? sampleRes : q.trim().length < 2 ? { k: "idle" } : remote;
  const groups = res.k === "done" ? groupVariants(res.products) : [];

  function choose(p: CatalogueProduct) {
    reset(sample ? { kind: "fixture", name: "catalogue" } : { kind: "live" });
    const c = catalogueToCurrent(p);
    update({ scan: c, portions: {} });
    router.push(destinationAfterFind(c, update));
  }
  function pickGroup(g: ProductGroup) {
    if (g.variants.length === 1) choose(g.variants[0]);
    else setOpen(g);
  }

  if (!ready) return null;
  return (
    <>
      <Header sample={sample} step={1} />
      <main className="page-in mx-auto w-full max-w-xl px-4 pb-[calc(var(--nav-h)+2rem)] pt-5">
        <h1 className="text-3xl font-extrabold sm:text-4xl">{t("search.title")}</h1>
        <p className="mt-1 text-ink-2">{t("search.scope")}</p>
        <label htmlFor="q" className="sr-only">
          {t("search.placeholder")}
        </label>
        <input
          id="q"
          type="search"
          autoComplete="off"
          enterKeyHint="search"
          value={q}
          onChange={(e) => {
            setOpen(null);
            update({ searchDraft: e.target.value.slice(0, 60) });
          }}
          placeholder={t("search.placeholder")}
          className="mt-4 min-h-14 w-full rounded-2xl border border-line bg-surface px-4 text-lg font-bold"
        />

        <div aria-live="polite" className="mt-4">
          {res.k === "loading" && <p className="font-bold">{t("search.searching")}</p>}
          {res.k === "error" && <Alert>{t(res.message)}</Alert>}

          {open ? (
            <section>
              <h2 className="text-lg font-extrabold">
                {open.brand} {open.name}
              </h2>
              <p className="text-ink-2">{t("search.pickVariant")}</p>
              <ul className="mt-2 divide-y divide-line rounded-2xl border border-line bg-surface">
                {open.variants.map((p) => (
                  <li key={p.id}>
                    <button type="button" onClick={() => choose(p)} className="pressable flex min-h-14 w-full items-center justify-between gap-3 px-4 text-left">
                      <span className="font-bold">{p.variant}</span>
                      <span className="flex items-center gap-1 text-ink-2">
                        {p.netQty} {p.netUnit} <IconChevron size={18} />
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
              <button type="button" onClick={() => setOpen(null)} className="mt-2 min-h-11 font-bold underline decoration-primary decoration-2">
                {t("search.back")}
              </button>
            </section>
          ) : (
            groups.length > 0 && (
              <ul className="divide-y divide-line rounded-2xl border border-line bg-surface">
                {groups.map((g) => (
                  <li key={g.key}>
                    <button type="button" onClick={() => pickGroup(g)} className="pressable flex min-h-14 w-full items-center justify-between gap-3 px-4 py-2 text-left">
                      <span>
                        <span className="block font-bold">
                          {g.brand} {g.name}
                        </span>
                        <span className="text-[14px] text-ink-2">
                          {g.variants.length === 1 ? `${g.variants[0].variant} · ${g.variants[0].netQty} ${g.variants[0].netUnit}` : t("search.variants", { n: g.variants.length })}
                        </span>
                      </span>
                      <IconChevron size={18} />
                    </button>
                  </li>
                ))}
              </ul>
            )
          )}

          {res.k === "done" && groups.length === 0 && (
            <div className="rounded-2xl border border-dashed border-line-strong bg-surface p-4">
              <p className="font-bold">{t("search.none")}</p>
              <div className="mt-3 grid gap-2 sm:grid-cols-2">
                <Link href="/barcode" className="pressable flex min-h-12 items-center justify-center gap-2 rounded-xl border border-line bg-primary px-4 font-bold">
                  <IconBarcode size={20} /> {t("home.scanBarcode")}
                </Link>
                <Link href="/scan" className="pressable flex min-h-12 items-center justify-center gap-2 rounded-xl border border-line bg-surface px-4 font-bold">
                  <IconCamera size={20} /> {t("home.photoLabel")}
                </Link>
              </div>
            </div>
          )}
        </div>
        {res.k === "idle" && (
          <p className="mt-4 text-[14px] text-ink-3">
            {t("search.tip")}{" "}
            <Link href="/barcode" className="font-bold underline decoration-primary decoration-2">
              {t("home.scanBarcode")}
            </Link>
          </p>
        )}
      </main>
    </>
  );
}
