"use client";
// "Why this?" — where an alternative comes from and why it is shown, built only from the real pipeline data the
// server returned (coverage counts, category, basis, rank). No invented counts, no fake percentages.
import { Expander } from "./ui";
import { t } from "@/lib/i18n";
import { freshnessOf } from "@/nutrition/freshness";
import type { Candidate, Goal } from "@/nutrition/alternatives";
import type { Coverage } from "@/lib/off/candidates";

const tagLabel = (tag: string) => tag.replace(/^en:/, "").replace(/-/g, " ");

export function WhyThis({ coverage, basis, goal, best, rank, total }: { coverage: Coverage[]; basis: "g" | "ml"; goal: Goal; best: Candidate; rank: number; total: number }) {
  const used = coverage[coverage.length - 1];
  if (!used) return null;
  const first = coverage[0];
  const fresh = freshnessOf(used.retrievedAt);
  const lines = [
    t("why.source", { date: used.retrievedAt.slice(0, 10), fresh: t(fresh.status === "stale" ? "why.stale" : "why.recent") }),
    t("why.category", { category: tagLabel(used.categoryTag) }),
    ...(coverage.length > 1 ? [t("why.fallback", { first: tagLabel(first.categoryTag), firstEligible: first.eligible, used: tagLabel(used.categoryTag) })] : []),
    t("why.basis", { unit: basis }),
    t("why.goal", { goal: t(`choose.goal_${goal}`).toLowerCase() }),
    t("why.samePack"),
    t("why.counts", { total: used.totalMatchingRecords, fetched: used.fetched, evaluated: used.evaluated, eligible: used.eligible }),
    ...((used.suspicious ?? 0) > 0 ? [t("why.suspicious", { n: used.suspicious })] : []),
    t("why.rank", { rank, total, alt: best.goal.alternative.display, orig: best.goal.original.display, unit: basis }),
    best.tradeOffs.length ? t("why.tradeoffs", { n: best.tradeOffs.length }) : t("why.noTradeoffs"),
    t("why.reliability"),
  ];
  return (
    <Expander label={t("why.title")} tone="panel" className="mt-3">
      <ul className="list-disc space-y-1.5 pl-5 text-[15px] text-ink-2">
        {lines.map((l) => (
          <li key={l}>{l}</li>
        ))}
      </ul>
    </Expander>
  );
}
