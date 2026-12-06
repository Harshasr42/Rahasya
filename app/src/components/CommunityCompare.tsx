"use client";
// Compare for barcode (Open Food Facts) products: one clear objective, same exact category, India-tagged community
// records ranked locally by the deterministic engine. Curated vs community groups stay visibly separate; coverage
// says exactly what was checked. Never presented as market-wide or as verified.
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { useApp, type CurrentProduct } from "./AppState";
import { VersusCard } from "./VersusCard";
import { WhyThis } from "./WhyThis";
import { Alert, EvidenceStamp } from "./ui";
import { t } from "@/lib/i18n";
import { availableGoals, GOAL_DIRECTION, type Candidate, type Goal } from "@/nutrition/alternatives";
import type { Coverage } from "@/lib/off/candidates";
import { displayName, LOOKUP_ERROR } from "@/lib/productView";

type Resp = { status: "ok" | "none"; reason?: string; candidates: Candidate[]; coverage: Coverage[]; basis?: "g" | "ml"; categoryTag?: string };
type State = { k: "loading" } | { k: "done"; r: Resp } | { k: "error"; message: string };

const tagLabel = (tag: string) => tag.replace(/^en:/, "").replace(/-/g, " ");

export function CommunityCompare({ scan, sample, title }: { scan: CurrentProduct; sample: boolean; title: ReactNode }) {
  const { data, update } = useApp();
  const goals = useMemo(() => availableGoals(scan.nutrients), [scan.nutrients]);
  const goal: Goal | null = goals.includes(data.goal) ? data.goal : (goals[0] ?? null);
  const [state, setState] = useState<State>({ k: "loading" });
  const [pick, setPick] = useState(0);
  const code = scan.product.barcode ?? "";

  useEffect(() => {
    if (!goal || !code) return;
    let cancelled = false;
    const ctrl = new AbortController();
    const done = (s: State) => !cancelled && (setState(s), setPick(0));
    (async () => {
      done({ k: "loading" });
      try {
        if (sample) {
          const { sampleCompare } = await import("@/fixtures/sampleCompare");
          done({ k: "done", r: (await sampleCompare(scan.product, scan.nutrients, goal)) as Resp });
          return;
        }
        if (typeof navigator !== "undefined" && navigator.onLine === false) return done({ k: "error", message: LOOKUP_ERROR.offline.message });
        const res = await fetch("/api/products/compare", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ barcode: code, goal }),
          signal: ctrl.signal,
        });
        const body = (await res.json().catch(() => null)) as (Resp & { error?: { code: string } }) | null;
        if (res.ok && body) return done({ k: "done", r: body });
        const m = LOOKUP_ERROR[body?.error?.code ?? ""]?.message ?? "lookup.unavailable";
        done({ k: "error", message: m });
      } catch (e) {
        if ((e as Error).name !== "AbortError") done({ k: "error", message: LOOKUP_ERROR.offline.message });
      }
    })();
    return () => {
      cancelled = true;
      ctrl.abort();
    };
  }, [goal, code, sample, scan.product, scan.nutrients]);

  const label = displayName(scan.product.brand, scan.product.name) || t("product.nameUnknown");
  const r = state.k === "done" ? state.r : null;
  const ok = r && r.status === "ok" && r.candidates.length > 0;
  const idx = ok ? Math.min(pick, r.candidates.length - 1) : 0;
  const best = ok ? r.candidates[idx] : null;
  const unit = r?.basis ?? "g";
  const cov = r?.coverage[r.coverage.length - 1];

  // Editorial split on desktop: the question and the evidence on the left, the comparison wide on the right.
  // On phones the two wrappers dissolve (display: contents) and `order` keeps the reading sequence.
  return (
    <div className="flex flex-col lg:grid lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] lg:items-start lg:gap-x-16">
      <div className="contents lg:block">
        <div className="order-1">{title}</div>
        {!goal ? (
          <p className="order-2 mt-6 rounded-2xl border border-dashed border-line-strong bg-surface p-5 font-bold">{t("choose.noGoals")}</p>
        ) : (
          <section className="order-2 mt-6" aria-labelledby="goal-h">
            <h2 id="goal-h" className="eyebrow text-ink-3">{t("choose.compareFor")}</h2>
            <div aria-hidden="true" className="mt-3 h-px w-10 bg-primary" />
            <div role="radiogroup" aria-labelledby="goal-h" className="mt-4 flex flex-wrap gap-2">
              {goals.map((g) => (
                <button
                  key={g}
                  type="button"
                  role="radio"
                  aria-checked={g === goal}
                  onClick={() => update({ goal: g })}
                  className={`pressable min-h-11 rounded-full border px-4 text-[15px] font-medium transition-colors duration-200 ${g === goal ? "border-primary bg-primary text-on-primary" : "border-line bg-surface/80 hover:bg-surface"}`}
                >
                  {t(`choose.goal_${g}`)}
                </button>
              ))}
            </div>
          </section>
        )}
        {r && (
          <div className="order-3 mt-6">
            {ok && <EvidenceStamp status="external_community" />}
            {cov && (
              <p className="mt-3 max-w-[60ch] text-[14px] leading-relaxed text-ink-2">
                {t("choose.coverage", { evaluated: cov.evaluated, total: cov.totalMatchingRecords, category: tagLabel(cov.categoryTag), eligible: cov.eligible })}
                {(cov.suspicious ?? 0) > 0 && ` ${t("why.suspicious", { n: cov.suspicious })}`}
              </p>
            )}
          </div>
        )}
        {best && r && goal && (
          <div className="order-6">
            <WhyThis coverage={r.coverage} basis={unit} goal={goal} best={best} rank={idx + 1} total={r.candidates.length} />
            <p className="mt-2 text-[14px] text-ink-2">
              {t("choose.indiaListed")} {t("choose.checkPack")}
            </p>
          </div>
        )}
      </div>

      <div className="contents lg:block lg:pt-2" aria-live="polite">
        <div className="order-5">
          {goal && state.k === "loading" && (
            <div className="mt-6 space-y-3" role="status">
              <p className="font-bold">{t("choose.searching")}</p>
              {[0, 1, 2].map((i) => (
                <div key={i} className="skeleton h-16 rounded-2xl" style={{ animationDelay: `${i * 120}ms` }} />
              ))}
            </div>
          )}
          {goal && state.k === "error" && (
            <div className="mt-6">
              <Alert>{t(state.message)}</Alert>
            </div>
          )}
          {r && !ok && (
            <p role="status" className="rise mt-6 rounded-2xl border border-dashed border-line-strong bg-surface p-5 text-lg font-bold">
              {t(r.reason === "no_category" ? "choose.noneNoCategory" : "choose.none")}
            </p>
          )}
          {best && !best.assessment.eligible && !r!.candidates.some((c) => c.assessment.eligible) && (
            <div role="status" className="rise mt-6 rounded-2xl border border-dashed border-line-strong bg-surface/90 p-5">
              <p className="text-lg font-semibold">{t("verdict.noneEligible")}</p>
              <p className="mt-1 text-[14px] text-ink-2">{t("verdict.closest")}</p>
            </div>
          )}
          {best && goal && <VersusCard key={`${best.product.id}-${goal}`} best={best} portionText={t("choose.per100", { unit })} scanLabel={label} />}
          {ok && goal && r.candidates.length > 1 && <MoreOptions r={r} pick={idx} setPick={setPick} goal={goal} />}
        </div>
      </div>
    </div>
  );
}

function MoreOptions({ r, pick, setPick, goal }: { r: Resp; pick: number; setPick: (i: number) => void; goal: Goal }) {
  return (
    <section className="mt-6">
      <h3 className="text-xl">{t("choose.moreOptions", { n: r.candidates.length - 1 })}</h3>
      <ul className="stagger mt-3 divide-y divide-line overflow-hidden rounded-2xl border border-line bg-surface/95">
        {r.candidates.map((c, i) =>
          i === pick ? null : (
            <li key={c.product.id}>
              <button type="button" onClick={() => setPick(i)} className="pressable flex min-h-14 w-full items-center justify-between gap-3 px-4 py-2 text-left hover:bg-muted/60">
                <span className="min-w-0">
                  <span className="block truncate font-semibold">{displayName(c.product.brand, c.product.name)}</span>
                  <span className="text-[13px] text-ink-3">{c.product.variant}</span>
                </span>
                <span className="shrink-0 text-right">
                  <span className="num block text-xl">{c.goal.alternative.display}</span>
                  <span className="text-[12px] text-ink-3">
                    {GOAL_DIRECTION[goal] === "higher" ? "↑" : "↓"} vs {c.goal.original.display}
                  </span>
                </span>
              </button>
            </li>
          ),
        )}
      </ul>
    </section>
  );
}
