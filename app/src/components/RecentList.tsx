"use client";
// "Recently checked" on the home screen: one tap reopens a product WITHOUT a new photo. Kept on this device only.
import Link from "next/link";
import { t } from "@/lib/i18n";
import { forgetRecent, keyOf, setSaved, useRecents } from "@/lib/recents";
import { freshnessOf } from "@/nutrition/freshness";
import { IconChevron, IconClock, IconClose, IconStar } from "./icons";

export function RecentList({ only, limit, empty }: { only?: "saved" | "history"; limit?: number; empty?: React.ReactNode } = {}) {
  const all = useRecents();
  const recents = (only === "saved" ? all.filter((r) => r.saved) : only === "history" ? all.filter((r) => !r.saved) : all).slice(0, limit ?? all.length);
  if (recents.length === 0)
    return empty ?? <p className="mt-2 rounded-2xl border border-dashed border-line-strong px-4 py-4 text-ink-2">{t("home.recentEmpty")}</p>;
  const saved = recents.filter((r) => r.saved);
  const others = recents.filter((r) => !r.saved);
  return (
    <ul className="mt-2 divide-y divide-line overflow-hidden rounded-2xl border border-line bg-surface shadow-[var(--shadow-soft)]">
      {[...saved, ...others].map((r) => {
        const f = freshnessOf(r.checkedAt);
        return (
          <li key={keyOf(r)} className="flex items-stretch">
            <Link
              href={`/product?open=${encodeURIComponent(keyOf(r))}`}
              // Offline: a plain page load is served by the service worker; a client-side navigation would first try
              // (and fail) to fetch the page data from the server.
              onClick={(e) => {
                if (navigator.onLine) return;
                e.preventDefault();
                location.assign(e.currentTarget.href);
              }}
              className="pressable flex min-h-16 min-w-0 flex-1 items-center gap-3 px-4 py-2 hover:bg-muted">
              {r.saved ? <IconStar size={20} filled className="shrink-0 text-accent-ink" /> : <IconClock size={20} className="shrink-0 text-ink-3" />}
              <span className="min-w-0 flex-1">
                <span className="block truncate font-bold">{r.label}</span>
                <span className="block text-[13px] text-ink-3">
                  {r.sample && `${t("app.sampleBadge")} · `}
                  {f.status === "not_checked" ? t("product.notChecked") : f.status === "stale" ? t("home.recentStale") : t("home.recentChecked", { date: f.checkedAt.slice(0, 10) })}
                </span>
              </span>
              <IconChevron size={18} className="shrink-0" />
            </Link>
            <button
              type="button"
              onClick={() => (only === "saved" ? setSaved(keyOf(r), false) : forgetRecent(keyOf(r)))}
              aria-label={t("home.recentRemove", { label: r.label })}
              className="pressable grid w-12 shrink-0 place-items-center text-ink-3 hover:text-ink"
            >
              <IconClose size={16} />
            </button>
          </li>
        );
      })}
    </ul>
  );
}
