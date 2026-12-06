"use client";
// "This packet vs Alternative worth considering" — doc 04 §6 template, doc 02 §4.
// Bars share one zero-based scale per nutrient; the advantage and every trade-off are stated in words.
import { useState } from "react";
import { t } from "@/lib/i18n";
import { GOAL_DIRECTION, type Candidate, type Comparison, type Goal } from "@/nutrition/alternatives";
import { IconBasket, IconCheck } from "./icons";
import { displayName } from "@/lib/productView";
import { AnimatedNumber, EvidenceStamp } from "./ui";
import { VerdictPanel } from "./VerdictPanel";

function Bars({ c, highlight }: { c: Comparison; highlight: "alt" | "orig" }) {
  const o = Number(c.original.value);
  const a = Number(c.alternative.value);
  const max = Math.max(o, a, 0) || 1;
  const row = (label: string, value: number, display: string, strong: boolean, alt: boolean) => (
    <div className="grid grid-cols-[6.75rem_1fr_auto] items-center gap-3 sm:grid-cols-[8rem_1fr_auto]">
      <span className="truncate text-[12px] font-medium uppercase tracking-[0.14em] text-ink-3">{label}</span>
      <span className="h-2.5 overflow-hidden rounded-full bg-muted" aria-hidden="true">
        <span
          className={`block h-full origin-left rounded-full transition-transform duration-700 ease-[var(--ease-out)] ${alt ? "bg-ink-2" : "bg-primary/70"}`}
          style={{ transform: `scaleX(${Math.max(value / max, value > 0 ? 0.02 : 0)})` }}
        />
      </span>
      <AnimatedNumber value={display} className={`num min-w-[4.5ch] text-right ${strong ? "text-2xl text-ink" : "text-xl text-ink-2"}`} />
    </div>
  );
  return (
    <div className="space-y-2">
      {row(t("choose.original"), o, c.original.display, highlight === "orig", false)}
      {row(t("choose.alternativeShort"), a, c.alternative.display, highlight === "alt", true)}
    </div>
  );
}

export function VersusCard({ best, portionText, scanLabel, onSave }: { best: Candidate; portionText: string; scanLabel: string; onSave?: () => void }) {
  const [saved, setSaved] = useState(false);
  const p = best.product;
  const nutrient = (id: string) => t(`nutrient.${id}`).toLowerCase();
  return (
    <article className="rise mt-6 overflow-hidden rounded-[20px] border border-line bg-surface/95 shadow-[var(--shadow-soft)] backdrop-blur-sm">
      <div className="relative grid grid-cols-2 border-b border-line bg-muted/60">
        <div className="p-4 pr-6 sm:p-6 sm:pr-8">
          <div className="text-[12px] font-medium uppercase tracking-[0.14em] text-ink-3">{t("choose.original")}</div>
          <div className="mt-1.5 font-[family-name:var(--font-display)] text-xl leading-tight text-ink-2 sm:text-2xl">{scanLabel}</div>
        </div>
        <div className="border-l border-line p-4 pl-6 sm:p-6 sm:pl-8">
          <div className="text-[12px] font-medium uppercase tracking-[0.14em] text-primary-ink">{t("choose.alternative")}</div>
          <div className="mt-1.5 font-[family-name:var(--font-display)] text-xl leading-tight text-ink sm:text-2xl">{displayName(p.brand, p.name)}</div>
          <div className="mt-0.5 text-[13px] text-ink-2">{p.variant}</div>
        </div>
        <span aria-hidden="true" className="absolute left-1/2 top-1/2 grid size-8 -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full bg-primary text-[11px] font-bold uppercase tracking-wide text-on-primary ring-4 ring-surface">
          {t("choose.vs")}
        </span>
      </div>

      <VerdictPanel a={best.assessment} unit={best.goal.original.unit ?? "g"} />
      <div className="divide-y divide-line px-4 sm:px-6">
        <section className="py-5">
          <h3 className="flex items-center gap-2.5 text-lg sm:text-xl">
            <span className="grid size-7 shrink-0 place-items-center rounded-full bg-primary-wash text-primary-ink">
              <IconCheck size={15} />
            </span>
            {t(GOAL_DIRECTION[best.goal.nutrientId as Goal] === "higher" ? "choose.higherIn" : "choose.lowerIn", { nutrient: nutrient(best.goal.nutrientId), portion: portionText })}
          </h3>
          <div className="mt-3">
            <Bars c={best.goal} highlight="alt" />
          </div>
        </section>

        {best.tradeOffs.length ? (
          best.tradeOffs.map((x) => (
            <section key={x.nutrientId} className="py-5">
              <h3 className="flex items-center gap-2.5 text-lg sm:text-xl">
                <span aria-hidden="true" className="grid size-7 shrink-0 place-items-center rounded-full bg-accent-wash text-[15px] font-bold text-accent-ink">!</span>
                {t(x.nutrientId === "protein" ? "choose.tradeOffLower" : "choose.tradeOff", { nutrient: nutrient(x.nutrientId) })}
              </h3>
              <div className="mt-3">
                <Bars c={x} highlight="alt" />
              </div>
            </section>
          ))
        ) : (
          <p className="py-5 text-[15px] text-ink-2">{t("choose.noTradeOff")}</p>
        )}

        <dl className="grid gap-3 py-5 text-[15px]">
          <div className="flex flex-wrap items-center gap-2">
            <dt className="font-[family-name:var(--font-display)] text-lg">{t("choose.evidence")}:</dt>
            <dd className="flex flex-wrap items-center gap-2">
              <EvidenceStamp status={p.evidenceStatus} />
              <span className="text-ink-2">
                {p.evidenceStatus === "external_community"
                  ? t("choose.retrieved", { date: p.lastVerifiedAt.slice(0, 10) })
                  : best.stale
                    ? t("choose.lastChecked", { date: p.lastVerifiedAt })
                    : t("choose.checked", { date: p.lastVerifiedAt })}
              </span>
            </dd>
          </div>
          <div className="flex flex-wrap gap-x-2 gap-y-1">
            <dt className="font-semibold">{t("choose.allergens")}:</dt>
            <dd>{p.allergensDeclared ?? t("choose.allergensNotAvailable")}</dd>
            {best.noAllergenClaim && <dd className="w-full text-ink-2">{t("choose.noAllergenClaim")}</dd>}
            {best.conflicts.map((c) => (
              <dd key={c} className="w-full text-ink-2">
                {c}
              </dd>
            ))}
          </div>
        </dl>

        {onSave && (
        <div className="py-5">
        <button
          type="button"
          onClick={() => {
            onSave();
            setSaved(true);
          }}
          className={`pressable relative flex min-h-14 w-full items-center justify-center gap-2 overflow-hidden rounded-2xl border border-line text-lg font-extrabold transition-colors duration-300 ${saved ? "bg-ink text-bg" : "bg-primary text-ink"}`}
        >
          <span className={`flex items-center gap-2 transition-[opacity,transform,filter] duration-300 ${saved ? "translate-y-0" : ""}`} key={saved ? "s" : "n"}>
            {saved ? <IconCheck size={22} /> : <IconBasket size={22} />}
            {saved ? t("choose.saved") : t("choose.save")}
          </span>
        </button>
        </div>
        )}
      </div>
    </article>
  );
}
