"use client";
// Compare for barcode (Open Food Facts) products: one clear objective, same exact category, India-tagged community
// records ranked locally by the deterministic engine. Curated vs community groups stay visibly separate; coverage
// says exactly what was checked. Never presented as market-wide or as verified.
import { useEffect, useMemo, useState } from "react";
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

export function CommunityCompare({ scan, sample }: { scan: CurrentProduct; sample: boolean }) {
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

  if (!goal) return <p className="mt-6 rounded-2xl border border-dashed border-line-strong bg-surface p-5 font-bold">{t("choose.noGoals")}</p>;
  const label = displayName(scan.product.brand, scan.product.name) || t("product.nameUnknown");

  return (
    <>
      <section className="mt-4" aria-labelledby="goal-h">
        <h2 id="goal-h" className="text-lg font-semibold">{t("choose.compareFor")}</h2>
        <div role="radiogroup" aria-labelledby="goal-h" className="mt-2 flex flex-wrap gap-2">
          {goals.map((g) => (
            <button
              key={g}
              type="button"
              role="radio"
              aria-checked={g === goal}
              onClick={() => update({ goal: g })}
              className={`pressable min-h-11 rounded-full border border-line px-4 text-[15px] font-bold transition-colors duration-200 ${g === goal ? "border-primary bg-primary text-on-primary" : "bg-surface"}`}
            >
              {t(`choose.goal_${g}`)}
            </button>
          ))}
        </div>
      </section>

      <div aria-live="polite">
        {state.k === "loading" && (
          <div className="mt-6 space-y-3" role="status">
            <p className="font-bold">{t("choose.searching")}</p>
            {[0, 1, 2].map((i) => (
              <div key={i} className="skeleton h-16 rounded-2xl" style={{ animationDelay: `${i * 120}ms` }} />
            ))}
          </div>
        )}
        {state.k === "error" && (
          <div className="mt-6">
            <Alert>{t(state.message)}</Alert>
          </div>
        )}
        {state.k === "done" && <Result r={state.r} pick={pick} setPick={setPick} label={label} goal={goal} />}
      </div>
    </>
  );
}

function Result({ r, pick, setPick, label, goal }: { r: Resp; pick: number; setPick: (i: number) => void; label: string; goal: Goal }) {
  const cov = r.coverage[r.coverage.length - 1];
  const coverageLine = cov && (
    <p className="mt-3 text-[14px] text-ink-2">
      {t("choose.coverage", { evaluated: cov.evaluated, total: cov.totalMatchingRecords, category: tagLabel(cov.categoryTag), eligible: cov.eligible })}
      {(cov.suspicious ?? 0) > 0 && ` ${t("why.suspicious", { n: cov.suspicious })}`}
    </p>
  );
  if (r.status !== "ok" || r.candidates.length === 0)
    return (
      <>
        <p role="status" className="rise mt-6 rounded-2xl border border-dashed border-line-strong bg-surface p-5 text-lg font-bold">
          {t(r.reason === "no_category" ? "choose.noneNoCategory" : "choose.none")}
        </p>
        {coverageLine}
      </>
    );
  const best = r.candidates[Math.min(pick, r.candidates.length - 1)];
  const unit = r.basis ?? "g";
  return (
    <>
      <div className="mt-6">
        <EvidenceStamp status="external_community" />
      </div>
      {coverageLine}
      <VersusCard key={`${best.product.id}-${goal}`} best={best} portionText={t("choose.per100", { unit })} scanLabel={label} />
      <WhyThis coverage={r.coverage} basis={unit} goal={goal} best={best} rank={Math.min(pick, r.candidates.length - 1) + 1} total={r.candidates.length} />
      <p className="mt-2 text-[14px] text-ink-2">
        {t("choose.indiaListed")} {t("choose.checkPack")}
      </p>
      {r.candidates.length > 1 && (
        <section className="mt-5">
          <h3 className="font-extrabold">{t("choose.moreOptions", { n: r.candidates.length - 1 })}</h3>
          <ul className="stagger mt-2 divide-y divide-line overflow-hidden rounded-2xl border border-line bg-surface">
            {r.candidates.map((c, i) =>
              i === pick ? null : (
                <li key={c.product.id}>
                  <button type="button" onClick={() => setPick(i)} className="pressable flex min-h-14 w-full items-center justify-between gap-3 px-4 py-2 text-left">
                    <span className="min-w-0">
                      <span className="block truncate font-bold">
                        {displayName(c.product.brand, c.product.name)}
                      </span>
                      <span className="text-[13px] text-ink-3">{c.product.variant}</span>
                    </span>
                    <span className="shrink-0 text-right">
                      <span className="block text-lg font-extrabold">{c.goal.alternative.display}</span>
                      <span className="text-[12px] text-ink-3">{GOAL_DIRECTION[goal] === "higher" ? "↑" : "↓"} vs {c.goal.original.display}</span>
                    </span>
                  </button>
                </li>
              ),
            )}
          </ul>
        </section>
      )}
    </>
  );
}
