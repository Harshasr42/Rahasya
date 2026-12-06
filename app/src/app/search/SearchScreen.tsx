"use client";
// Search RAHASYA's checked catalogue (master plan §8). Debounced, catalogue-only (no Open Food Facts per keystroke).
// Results are grouped by product; the user picks the exact variant / pack, so values are never mixed across variants.
// When nothing matches, barcode and photo are one tap away.
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { destinationAfterFind, useApp } from "@/components/AppState";
import { Alert, Button, Header } from "@/components/ui";
import { IconBarcode, IconCamera, IconChevron, IconClose } from "@/components/icons";
import { buildSearchEntry, normalizeQuery } from "@/contracts";
import { t } from "@/lib/i18n";
import { searchCatalogue } from "@/lib/products";
import { catalogueToCurrent, groupVariants, searchLocal, type ProductGroup } from "@/lib/productView";
import { SAMPLE_CATALOGUE } from "@/fixtures";
import type { CatalogueProduct } from "@/types/catalogue";

/** Every result is tagged with the (normalised) query it answers, so a slow answer can never show under a newer query. */
type Res =
  | { k: "idle" }
  | { k: "loading" }
  | { k: "done"; products: CatalogueProduct[]; hasMore: boolean }
  | { k: "error"; message: string; retry: boolean };
type Remote = { for: string; res: Exclude<Res, { k: "idle" }> };
const DEBOUNCE_MS = 300;

export function SearchScreen() {
  const params = useSearchParams();
  const router = useRouter();
  const { data, update, reset, ready } = useApp();
  const sample = params.get("fixture") === "catalogue";
  const q = data.searchDraft;
  const nq = normalizeQuery(q);
  const searchable = nq.length >= 2;
  const [remote, setRemote] = useState<Remote | null>(null);
  const [open, setOpen] = useState<ProductGroup | null>(null);
  const [chooseError, setChooseError] = useState(false);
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
      .then((r) => setRemote({ for: query, res: r.ok ? { k: "done", products: r.products, hasMore: r.hasMore } : { k: "error", message: r.message, retry: r.retry } }))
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
  useEffect(() => () => ctrl.current?.abort(), []);

  const sampleRes: Res = useMemo(() => (searchable ? { k: "done", products: searchLocal(SAMPLE_CATALOGUE, nq), hasMore: false } : { k: "idle" }), [nq, searchable]);
  // Anything not answering the CURRENT query is not shown: until the answer arrives the screen says "searching".
  const res: Res = sample ? sampleRes : !searchable ? { k: "idle" } : remote && remote.for === nq ? remote.res : { k: "loading" };
  const groups = res.k === "done" ? groupVariants(res.products) : [];

  function choose(p: CatalogueProduct) {
    if (res.k !== "done") return;
    const entry = buildSearchEntry(nq, res.products, p, { hasMore: res.hasMore, sample });
    if (!entry) {
      setChooseError(true); // never continue with an entry that does not describe what the user saw
      return;
    }
    setChooseError(false);
    reset(sample ? { kind: "fixture", name: "catalogue" } : { kind: "live" });
    const c = catalogueToCurrent(p);
    update({ scan: c, portions: {}, entry });
    router.push(destinationAfterFind(c, update));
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

  if (!ready) return null;
  return (
    <>
      <Header sample={sample} step={1} />
      <main className="page-in mx-auto w-full max-w-xl px-4 pb-[calc(var(--nav-h)+2rem)] pt-5">
        <h1 className="text-3xl font-semibold sm:text-4xl">{t("search.title")}</h1>
        <p className="mt-1 text-ink-2">{t("search.scope")}</p>
        <form
          role="search"
          className="relative mt-4"
          onSubmit={(e) => {
            e.preventDefault(); // Enter searches at once, without waiting for the pause
            if (searchable && !sample) run(nq);
          }}
        >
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
            placeholder={t("search.placeholder")}
            className="min-h-14 w-full rounded-2xl border border-line bg-surface px-4 pr-14 text-lg font-bold [&::-webkit-search-cancel-button]:hidden"
          />
          {q && (
            <button type="button" onClick={clear} aria-label={t("search.clear")} className="pressable absolute right-1 top-1/2 grid size-12 -translate-y-1/2 place-items-center rounded-xl">
              <IconClose size={18} />
            </button>
          )}
        </form>
        {q.trim().length === 1 && <p className="mt-2 text-[14px] text-ink-3">{t("search.minChars")}</p>}

        <div aria-live="polite" className="mt-4" ref={list} onKeyDown={onListKey}>
          {res.k === "loading" && <p className="font-bold">{t("search.searching")}</p>}
          {res.k === "error" && (
            <Alert>
              <p>{t(res.message)}</p>
              {res.retry && (
                <Button variant="secondary" className="mt-2" onClick={() => run(nq)}>
                  {t("barcode.tryAgain")}
                </Button>
              )}
            </Alert>
          )}
          {chooseError && <Alert>{t("search.chooseFailed")}</Alert>}

          {open ? (
            <section>
              <h2 className="text-lg font-semibold">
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

          {res.k === "done" && res.hasMore && !open && <p className="mt-2 text-[14px] text-ink-3">{t("search.hasMore")}</p>}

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
