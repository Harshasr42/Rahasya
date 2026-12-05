"use client";
// Family Lens chart: one bar per person for the chosen nutrient, absolute amounts only (doc 02 §3).
// Neutral slate bars on one honest zero-based scale: no score, no colour judgement, % only for own targets.
import { useMemo, useState } from "react";
import { t } from "@/lib/i18n";
import { portionLabel } from "@/lib/labels";
import type { LensMemberResult } from "@/nutrition/familyLens";
import type { NutrientId } from "@/types/nutrition";
import { AnimatedNumber } from "./ui";

const PREFERRED: NutrientId[] = ["total_sugars", "sodium", "saturated_fat", "energy", "added_sugars", "total_fat"];

export function FamilyLensChart({ members }: { members: LensMemberResult[] }) {
  const available = useMemo(
    () => PREFERRED.filter((id) => members.some((m) => m.rows.some((r) => r.nutrientId === id && r.kind === "calculated"))).slice(0, 4),
    [members],
  );
  const [picked, setPicked] = useState<NutrientId | null>(null);
  const nutrient = picked && available.includes(picked) ? picked : available[0];
  if (!nutrient) return null;

  const rows = members.map((m) => ({ m, row: m.rows.find((r) => r.nutrientId === nutrient) ?? null }));
  const max = Math.max(...rows.map(({ row }) => (row?.unrounded ? Number(row.unrounded) : 0)), 0);

  return (
    <section aria-labelledby="lens-title" className="rise mt-5 overflow-hidden rounded-xl border-2 border-ink bg-card">
      <div className="label-rule-thin border-t-0 bg-ink px-4 py-3 text-paper">
        <h2 id="lens-title" className="text-lg font-extrabold">
          {t("family.chartTitle")}
        </h2>
        <p className="text-sm text-paper/80">{t("family.chartNote")}</p>
      </div>

      <div role="tablist" aria-label={t("family.chartTitle")} className="flex gap-1.5 overflow-x-auto border-b-2 border-ink bg-paper-2 p-2">
        {available.map((id) => {
          const on = id === nutrient;
          return (
            <button
              key={id}
              role="tab"
              aria-selected={on}
              type="button"
              onClick={() => setPicked(id)}
              className={`pressable min-h-11 shrink-0 rounded-full border-2 px-3.5 text-[15px] font-bold ${on ? "border-ink bg-turmeric text-ink" : "border-transparent text-ink-2 hover:border-hair"}`}
            >
              {t(`nutrient.${id}`)}
            </button>
          );
        })}
      </div>

      <ul className="divide-y divide-hair px-4 py-1" role="tabpanel">
        {rows.map(({ m, row }) => {
          const v = row?.unrounded ? Number(row.unrounded) : null;
          const ratio = v !== null && max > 0 ? v / max : 0;
          return (
            <li key={m.profileId} className="py-3">
              <div className="flex items-baseline justify-between gap-3">
                <div className="flex min-w-0 items-center gap-2.5">
                  <span aria-hidden="true" className="grid size-9 shrink-0 place-items-center rounded-full border-2 border-ink bg-turmeric-wash font-[family-name:var(--font-display)] font-extrabold">
                    {m.displayName.slice(0, 1).toUpperCase()}
                  </span>
                  <div className="min-w-0">
                    <div className="truncate font-bold">{m.displayName}</div>
                    <div className="text-[13px] text-ink-3">
                      {t("family.portion")}: {portionLabel(m.portion)}
                    </div>
                  </div>
                </div>
                {row && row.kind === "calculated" ? (
                  <AnimatedNumber value={row.display} className="text-2xl font-extrabold" />
                ) : (
                  <span className="text-[15px] text-ink-2">{row ? row.display : t("reason.not_extracted")}</span>
                )}
              </div>
              <div className="mt-2 h-3.5 overflow-hidden rounded-full bg-paper-2" aria-hidden="true">
                <div
                  className="h-full origin-left rounded-full bg-slate transition-transform duration-700 ease-[var(--ease-out)]"
                  style={{ transform: `scaleX(${Math.max(ratio, v ? 0.015 : 0)})` }}
                />
              </div>
              {row?.percentOfTarget && (
                <p className="mt-1 text-[13px] text-ink-2">
                  {t("family.ofTarget", { pct: row.percentOfTarget })} · {t("family.ownTarget")}
                </p>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
