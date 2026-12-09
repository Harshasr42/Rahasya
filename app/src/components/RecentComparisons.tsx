"use client";
import { useRouter } from "next/navigation";
import { useApp } from "@/components/AppState";
import { Sym } from "@/components/ui";
import { SK } from "@/components/stitchKit";
import { useComparisons } from "@/lib/compareHistory";
import { t } from "@/lib/i18n";
import { track } from "@/lib/usage";

/** Recent comparisons on this device: reopen one in the same comparison view (no network needed). */
export function RecentComparisons({ limit = HISTORY_MAX_SHOWN }: { limit?: number }) {
  const list = useComparisons();
  const { update } = useApp();
  const router = useRouter();
  if (!list?.length) return null;
  return (
    <section aria-labelledby="cmp-history-h" className={SK.section}>
      <h2 id="cmp-history-h" className={SK.h2}>
        {t("cmpHistory.title")}
      </h2>
      <p className="font-body text-body-sm text-on-surface-variant">{t("cmpHistory.note")}</p>
      <ul className="flex flex-col gap-gutter-xs">
        {list.slice(0, limit).map((e) => (
          <li key={e.id}>
            <button
              type="button"
              className="w-full min-h-12 inline-flex items-center gap-gutter-sm px-gutter-md py-2 rounded-lg bg-surface-container-lowest border border-outline-variant text-left font-label text-label-md text-on-surface hover:border-primary"
              onClick={() => {
                update({ comparison: { snapshot: e.snapshot, from: "history" }, pickingSlot: null });
                track("saved_reopened", { step: "comparison" });
                router.push("/compare");
              }}
            >
              <Sym name="compare_arrows" className="text-[20px] text-primary shrink-0" />
              <span className="min-w-0 flex-1">{t("cmpHistory.item", { a: e.snapshot.original.name ?? e.snapshot.original.ref, b: e.snapshot.alternative.name ?? e.snapshot.alternative.ref })}</span>
              <span className="shrink-0 font-body text-body-sm text-on-surface-variant">{e.at.slice(0, 10)}</span>
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
const HISTORY_MAX_SHOWN = 10;
