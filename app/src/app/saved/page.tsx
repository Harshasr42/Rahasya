"use client";
// Saved Alternatives (Stitch saved_alternatives/code.html), from the server (/api/saved). Below it, only when there is
// something to show: starred products and history (this device), shared links and the shopping list.
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { useApp } from "@/components/AppState";
import { RecentList } from "@/components/RecentList";
import { RecentComparisons } from "@/components/RecentComparisons";
import { Button, Header, Page, Sym, Toast } from "@/components/ui";
import { Badge, Banner, ProductTile, SK } from "@/components/stitchKit";
import { difference, SourceBadge } from "@/components/ComparisonView";
import { api, hasSession, liveConfigured } from "@/lib/browser";
import { t } from "@/lib/i18n";
import { clearSaved, useRecents } from "@/lib/recents";
import { revokeLink, useMyLinks } from "@/lib/shareLinksClient";
import { sideLabel } from "@/saved/build";
import { useSaved } from "@/saved/client";
import type { Goal } from "@/nutrition/alternatives";
import type { SavedItem } from "@/saved/snapshot";

const s = (k: string) => t(`stitch.savedAlternatives.${k}`);
const FILTERS: { key: string; goals: Goal[] | null }[] = [
  { key: "fAll", goals: null },
  { key: "fSugar", goals: ["total_sugars", "added_sugars"] },
  { key: "fSodium", goals: ["sodium"] },
  { key: "fProtein", goals: ["protein"] },
  { key: "fFibre", goals: ["fibre"] },
];
const EMPTY = "bg-surface-container-lowest border border-outline-variant rounded-xl p-gutter-xl shadow-sm flex flex-col items-center text-center gap-gutter-md";

export default function SavedPage() {
  const [toast, setToast] = useState<string | null>(null);
  return (
    <>
      <Header title={s("headerTitle")} sub={s("headerSub")} />
      <Page pad={184}>
        <Alternatives onToast={setToast} />
        <RecentComparisons />
        <OnDevice onToast={setToast} />
      </Page>
      <Toast message={toast} onDone={() => setToast(null)} />
    </>
  );
}

function Alternatives({ onToast }: { onToast: (m: string) => void }) {
  const saved = useSaved();
  const { update } = useApp();
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState("fAll");
  const all = saved.items.filter((i) => i.savedAt).sort((a, b) => b.savedAt!.localeCompare(a.savedAt!));
  const goals = FILTERS.find((f) => f.key === filter)!.goals;
  const q = query.trim().toLowerCase();
  const shown = all.filter((i) => (!goals || goals.includes(i.snapshot.goal)) && (!q || `${sideLabel(i.snapshot.alternative)} ${sideLabel(i.snapshot.original)}`.toLowerCase().includes(q)));

  const view = (i: SavedItem) => {
    update({ comparison: { snapshot: i.snapshot, from: "saved" }, pickingSlot: null });
    router.push("/compare");
  };
  const remove = async (i: SavedItem) => onToast(t((await saved.unsave(i.id)) === "ok" ? "savedAlt.removed" : "savedAlt.problem.error"));

  if (saved.status === "loading")
    return (
      <p role="status" className="font-body text-body-md text-on-surface-variant">
        {t("app.loading")}
      </p>
    );
  if (saved.status === "error" || saved.status === "not_ready" || saved.status === "unavailable")
    return (
      <Banner
        tone="warning"
        icon="cloud_off"
        title={t(`savedAlt.problem.${saved.status}`)}
        actions={
          saved.status === "error" ? (
            <button type="button" className={SK.pillPrimary} onClick={() => void saved.reload()}>
              {t("app.retry")}
            </button>
          ) : undefined
        }
      />
    );

  if (all.length === 0)
    return (
      <div className={EMPTY}>
        <div className="w-12 h-12 rounded-full bg-surface-container-low text-on-surface-variant flex items-center justify-center">
          <Sym name="favorite" className="text-[24px]" />
        </div>
        <div className="flex flex-col gap-gutter-xs">
          <h2 className="font-headline text-title-lg text-on-surface text-balance">{s("emptyTitle")}</h2>
          <p className="font-body text-body-md text-on-surface-variant text-pretty max-w-[280px]">{s("emptyBody")}</p>
          {saved.status === "signed_out" && <p className="font-body text-body-sm text-on-surface-variant">{t("savedAlt.signedOut")}</p>}
        </div>
        <Link href="/choose" className="inline-flex items-center justify-center gap-gutter-sm px-gutter-xl py-gutter-md rounded-full bg-primary text-on-primary font-label text-label-lg shadow-sm">
          <Sym name="explore" className="text-[20px]" />
          {s("exploreBtn")}
        </Link>
      </div>
    );

  return (
    <>
      <section aria-label={s("searchPlaceholder")} className="flex flex-col gap-gutter-md">
        <div className="relative flex items-center">
          <Sym name="search" className="text-[20px] text-on-surface-variant absolute left-3 pointer-events-none" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={s("searchPlaceholder")}
            aria-label={s("searchPlaceholder")}
            className="w-full pl-10 pr-3 py-gutter-sm rounded-xl bg-surface-container-lowest border border-outline-variant font-body text-body-md text-on-surface placeholder:text-on-surface-variant focus:border-primary"
          />
        </div>
        <div className="flex flex-wrap gap-gutter-xs" role="radiogroup" aria-label={s("headerSub")}>
          {FILTERS.map((f) => (
            <button
              key={f.key}
              type="button"
              role="radio"
              aria-checked={filter === f.key}
              onClick={() => setFilter(f.key)}
              className={`px-gutter-md py-gutter-xs rounded-full font-label text-label-sm transition-colors duration-state-change ${filter === f.key ? "bg-primary text-on-primary" : "bg-surface-container-lowest border border-outline-variant text-on-surface"}`}
            >
              {s(f.key)}
            </button>
          ))}
        </div>
        <div className="flex items-center justify-between gap-gutter-sm">
          <span role="status" className="font-label text-label-sm text-on-surface-variant tabular-nums">
            {t(shown.length === 1 ? "savedAlt.countOne" : "savedAlt.count", { n: shown.length })}
          </span>
          <div className="inline-flex items-center gap-gutter-xs px-gutter-sm py-gutter-xs rounded-full bg-surface-container-low border border-outline-variant">
            <Sym name="sort" className="text-[15px] text-on-surface-variant" />
            <span className="font-label text-label-sm text-on-surface-variant">{s("sortRecent")}</span>
          </div>
        </div>
      </section>

      <ul className="flex flex-col gap-gutter-md">
        {shown.map((i) => (
          <li key={i.id} className="bg-surface-container-lowest border border-outline-variant rounded-xl p-gutter-lg shadow-sm flex flex-col gap-gutter-md">
            <div className="flex items-start gap-gutter-md">
              <ProductTile />
              <div className="flex-1 min-w-0 flex flex-col gap-gutter-xs">
                <div className="flex items-start justify-between gap-gutter-xs">
                  <div className="min-w-0">
                    {i.snapshot.alternative.brand && <p className="font-label text-label-sm text-on-surface-variant">{i.snapshot.alternative.brand}</p>}
                    <h3 className="font-headline text-title-md text-on-surface text-pretty break-words">{i.snapshot.alternative.name ?? sideLabel(i.snapshot.alternative)}</h3>
                  </div>
                  <Sym name="favorite" className="text-[20px] text-primary shrink-0" fill />
                </div>
                <div className="flex flex-wrap items-center gap-gutter-xs">
                  <SourceBadge side={i.snapshot.alternative} short />
                  <Badge tone="neutral">{t(`choose.goal_${i.snapshot.goal}`)}</Badge>
                </div>
              </div>
            </div>
            <div className="rounded-lg bg-surface-container-low px-gutter-md py-gutter-sm flex items-center justify-between gap-gutter-sm">
              <span className="font-body text-body-sm text-on-surface font-semibold tabular-nums">{difference(i.snapshot)?.text ?? t("savedAlt.notComparable")}</span>
              <span className="font-body text-body-sm text-on-surface-variant shrink-0 tabular-nums">
                {t("savedAlt.savedOn", { date: new Date(i.savedAt!).toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" }) })}
              </span>
            </div>
            <div className="flex flex-col gap-gutter-xs pt-gutter-xs border-t border-outline-variant">
              <div className="grid grid-cols-2 gap-gutter-sm">
                <button type="button" onClick={() => view(i)} className="inline-flex items-center justify-center gap-gutter-xs px-gutter-md py-gutter-sm rounded-full bg-primary text-on-primary font-label text-label-sm">
                  <Sym name="compare_arrows" className="text-[16px]" />
                  {s("viewCompBtn")}
                </button>
                <button
                  type="button"
                  onClick={() => void remove(i)}
                  className="inline-flex items-center justify-center gap-gutter-xs px-gutter-md py-gutter-sm rounded-full bg-surface-container-lowest border border-outline-variant text-on-surface-variant font-label text-label-sm"
                >
                  <Sym name="delete_outline" className="text-[16px]" />
                  {s("removeBtn")}
                </button>
              </div>
              <Link href="/scan" className="w-full inline-flex items-center justify-center gap-gutter-xs px-gutter-md py-gutter-xs rounded-full text-primary font-label text-label-sm">
                <Sym name="qr_code_scanner" className="text-[16px]" />
                {s("compareAnotherBtn")}
              </Link>
            </div>
          </li>
        ))}
      </ul>
      {shown.length === 0 && (
        <div className={EMPTY}>
          <h3 className="font-headline text-title-md text-on-surface">{s("noMatchTitle")}</h3>
          <p className="font-body text-body-sm text-on-surface-variant text-pretty max-w-[260px]">{s("noMatchBody")}</p>
          <button type="button" className={SK.pillOutline} onClick={() => (setQuery(""), setFilter("fAll"))}>
            {s("resetFiltersBtn")}
          </button>
        </div>
      )}
      <p className="font-body text-body-sm text-on-surface-variant">{t("savedAlt.browserOnly")}</p>
    </>
  );
}

type ListItem = { id: string; label: string };

function OnDevice({ onToast }: { onToast: (m: string) => void }) {
  const recents = useRecents();
  const anySaved = recents.some((r) => r.saved);
  const links = useMyLinks();
  const [list, setList] = useState<ListItem[]>([]);
  const loadList = useCallback(async () => {
    try {
      if (!liveConfigured() || !(await hasSession())) return;
      const r = await api<{ items: { id: string; catalogue_products: { name: string; brand: string; variant: string } }[] }>("/api/list");
      setList(r.items.map((i) => ({ id: i.id, label: `${i.catalogue_products.brand} ${i.catalogue_products.name} · ${i.catalogue_products.variant}` })));
    } catch {
      onToast(t("app.errorGeneric"));
    }
  }, [onToast]);
  useEffect(() => {
    const id = setTimeout(() => void loadList(), 0);
    return () => clearTimeout(id);
  }, [loadList]);
  const removeItem = (id: string) => api("/api/list", { method: "DELETE", body: JSON.stringify({ id }) }).then(loadList, () => onToast(t("app.errorGeneric")));

  if (!recents.length && !links.length && !list.length) return null;
  return (
    <>
      {anySaved && (
        <section aria-labelledby="saved-h">
          <h2 id="saved-h" className={SK.h2}>
            {t("savedHub.starred")}
          </h2>
          <RecentList only="saved" />
          <div className="mt-3">
            <Button
              variant="secondary"
              onClick={async () => {
                if (!window.confirm(t("savedHub.clearConfirm"))) return;
                onToast(t((await clearSaved()) ? "savedHub.cleared" : "product.saveFailed"));
              }}
            >
              {t("savedHub.clearAll")}
            </Button>
          </div>
        </section>
      )}
      {recents.length > 0 && (
        <section aria-labelledby="history-h">
          <h2 id="history-h" className={SK.h2}>
            {t("savedHub.history")}
          </h2>
          <RecentList />
        </section>
      )}
      {links.length > 0 && (
        <section aria-labelledby="links-h">
          <h2 id="links-h" className={SK.h2}>
            {t("savedHub.links")}
          </h2>
          <ul className="mt-2 divide-y divide-line rounded-2xl border border-line bg-surface">
            {links.map((l) => (
              <li key={l.path} className="flex items-center justify-between gap-2 px-4 py-2">
                <span className="min-w-0">
                  <span className="block truncate font-bold">{l.label}</span>
                  <span className="block text-[13px] text-ink-3">{t("savedHub.linkUntil", { date: l.expiresAt.slice(0, 10) })}</span>
                </span>
                <Button variant="secondary" onClick={async () => onToast(t((await revokeLink(l.path)) ? "savedHub.linkOffDone" : "savedHub.linkOffFail"))}>
                  {t("savedHub.linkOff")}
                </Button>
              </li>
            ))}
          </ul>
        </section>
      )}
      {list.length > 0 && (
        <section aria-labelledby="list-h">
          <h2 id="list-h" className={SK.h2}>
            {t("list.title")}
          </h2>
          <ul className="mt-2 divide-y divide-line rounded-2xl border border-line bg-surface">
            {list.map((i) => (
              <li key={i.id} className="flex items-center justify-between gap-3 px-4 py-2">
                <span className="font-bold">{i.label}</span>
                <Button variant="ghost" onClick={() => void removeItem(i.id)}>
                  {t("list.remove")}
                </Button>
              </li>
            ))}
          </ul>
        </section>
      )}
      <p className="text-[14px] text-ink-3">
        {t("savedHub.device")}{" "}
        <Link href="/about#privacy" className="font-bold text-primary">
          {t("savedHub.privacyLink")}
        </Link>
      </p>
    </>
  );
}
