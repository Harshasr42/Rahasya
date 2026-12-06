"use client";
// "This packet vs Alternative worth considering" — doc 04 §6 template, doc 02 §4.
// Bars share one zero-based scale per nutrient; the advantage and every trade-off are stated in words.
import { useState } from "react";
import { t } from "@/lib/i18n";
import { GOAL_DIRECTION, type Candidate, type Comparison, type Goal } from "@/nutrition/alternatives";
import { IconBasket, IconCheck } from "./icons";
import { displayName } from "@/lib/productView";
import { AnimatedNumber, EvidenceStamp } from "./ui";

function Bars({ c, highlight }: { c: Comparison; highlight: "alt" | "orig" }) {
  const o = Number(c.original.value);
  const a = Number(c.alternative.value);
  const max = Math.max(o, a, 0) || 1;
  const row = (label: string, value: number, display: string, strong: boolean) => (
    <div className="grid grid-cols-[6.5rem_1fr_auto] items-center gap-3">
      <span className="truncate text-[13px] font-bold uppercase tracking-[0.05em] text-ink-3">{label}</span>
      <span className="h-3.5 overflow-hidden rounded-full bg-muted" aria-hidden="true">
        <span
          className={`block h-full origin-left rounded-full transition-transform duration-700 ease-[var(--ease-out)] ${strong ? "bg-ink-2" : "bg-info/40"}`}
          style={{ transform: `scaleX(${Math.max(value / max, value > 0 ? 0.02 : 0)})` }}
        />
      </span>
      <AnimatedNumber value={display} className={`text-right ${strong ? "text-xl font-extrabold" : "text-base font-bold text-ink-2"}`} />
    </div>
  );
  return (
    <div className="space-y-2">
      {row(t("choose.original"), o, c.original.display, highlight === "orig")}
      {row(t("choose.alternativeShort"), a, c.alternative.display, highlight === "alt")}
    </div>
  );
}

export function VersusCard({ best, portionText, scanLabel, onSave }: { best: Candidate; portionText: string; scanLabel: string; onSave?: () => void }) {
  const [saved, setSaved] = useState(false);
  const p = best.product;
  const nutrient = (id: string) => t(`nutrient.${id}`).toLowerCase();
  return (
    <article className="rise mt-6 overflow-hidden rounded-[24px] border border-line bg-surface">
      <div className="grid grid-cols-[1fr_auto_1fr] items-stretch border-b border-line">
        <div className="bg-muted p-4">
          <div className="text-[13px] font-bold uppercase tracking-[0.06em] text-ink-3">{t("choose.original")}</div>
          <div className="mt-1 font-bold leading-snug">{scanLabel}</div>
        </div>
        <div className="grid place-items-center border-x border-line bg-muted px-2 font-[family-name:var(--font-display)] text-sm font-extrabold text-ink-3">
          {t("choose.vs")}
        </div>
        <div className="bg-accent-wash p-4">
          <div className="text-[13px] font-bold uppercase tracking-[0.06em] text-ink-2">{t("choose.alternative")}</div>
          <div className="mt-1 font-extrabold leading-snug">
            {displayName(p.brand, p.name)}
          </div>
          <div className="text-[13px] text-ink-2">{p.variant}</div>
        </div>
      </div>

      <div className="space-y-5 p-4">
        <section>
          <h3 className="flex items-center gap-2 text-lg font-extrabold">
            <span className="grid size-6 place-items-center rounded-full bg-ink text-bg">
              <IconCheck size={14} />
            </span>
            {t(GOAL_DIRECTION[best.goal.nutrientId as Goal] === "higher" ? "choose.higherIn" : "choose.lowerIn", { nutrient: nutrient(best.goal.nutrientId), portion: portionText })}
          </h3>
          <div className="mt-3">
            <Bars c={best.goal} highlight="alt" />
          </div>
        </section>

        {best.tradeOffs.length ? (
          best.tradeOffs.map((x) => (
            <section key={x.nutrientId} className="rounded-2xl border border-accent-ink/60 bg-accent-wash/60 p-3">
              <h3 className="font-extrabold">{t(x.nutrientId === "protein" ? "choose.tradeOffLower" : "choose.tradeOff", { nutrient: nutrient(x.nutrientId) })}</h3>
              <div className="mt-2">
                <Bars c={x} highlight="alt" />
              </div>
            </section>
          ))
        ) : (
          <p className="text-[15px] text-ink-2">{t("choose.noTradeOff")}</p>
        )}

        <dl className="grid gap-2 border-t border-line pt-4 text-[15px]">
          <div className="flex flex-wrap items-center gap-2">
            <dt className="font-bold">{t("choose.evidence")}:</dt>
            <dd className="flex flex-wrap items-center gap-2">
              <EvidenceStamp status={p.evidenceStatus} label={p.isSample ? t("app.sampleBadge") : undefined} />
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
            <dt className="font-bold">{t("choose.allergens")}:</dt>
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
        )}
      </div>
    </article>
  );
}
