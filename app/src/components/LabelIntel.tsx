"use client";
// Label intelligence inside Quick View (FINAL-BUILD-PLAN Phase 3): sugar in teaspoons, allergen and diet alerts in
// four states, and the ingredient decoder. All matching runs on this device; family allergens never leave it.
import { useMemo } from "react";
import { Expander } from "./ui";
import { t } from "@/lib/i18n";
import { liveMembers, useFamily } from "@/family/store";
import type { LensRow } from "@/nutrition/familyLens";
import { allergenAlerts, decodeIngredients, dietAlert, teaspoons, type AlertResult, type DietRule } from "@/nutrition/labelIntel";
import { INS_META } from "@/data/refs/insCodex";
import { SUGAR_ALIASES_META } from "@/data/refs/sugarAliases";
import { DIET_TERMS_META } from "@/data/refs/dietTerms";

const grams = (r: LensRow | undefined) => (r && r.kind === "calculated" && r.unit === "g" ? r.unrounded : null);

const approx = (n: string) => (n.startsWith("less") ? t("intel.tspLess") : t("intel.tsp", { n }));

/** "≈ 9 tsp total sugar" for the chosen portion. Added sugar, when declared, is a separate line. */
export function SugarSpoons({ rows }: { rows: LensRow[] }) {
  const total = teaspoons(grams(rows.find((r) => r.nutrientId === "total_sugars")));
  const added = teaspoons(grams(rows.find((r) => r.nutrientId === "added_sugars")));
  if (total === null) return null;
  return (
    <p className="mt-3 text-[15px] text-ink-2" data-testid="teaspoons">
      <span className="font-bold text-ink">{approx(total)}</span> {t("intel.tspTotal")}
      {added !== null && <> · {t("intel.tspAddedLabel")} {approx(added)}</>}
      <span className="block text-[13px] text-ink-3">{t("intel.tspHow")}</span>
    </p>
  );
}

const TONE: Record<AlertResult["state"], string> = {
  present: "border-danger bg-danger-wash",
  may_contain: "border-caution bg-caution-wash",
  not_found: "border-line bg-surface",
  insufficient: "border-line bg-muted",
};

function AlertRow({ label, r, who }: { label: string; r: AlertResult; who: string[] }) {
  return (
    <li className={`rounded-xl border px-3 py-2 ${TONE[r.state]}`}>
      <p className="font-bold">
        {label}: {t(`intel.state.${r.state}`)}
      </p>
      {who.length > 0 && <p className="text-[14px]">{t("intel.forWho", { names: who.join(", ") })}</p>}
      {r.evidence.length > 0 && <p className="text-[14px] text-ink-2">{t("intel.because", { words: r.evidence.join(", ") })}</p>}
    </li>
  );
}

export function LabelDetails({ ingredients, allergenTags, tracesTags }: { ingredients?: string | null; allergenTags?: string[]; tracesTags?: string[] }) {
  const fam = useFamily();
  const members = liveMembers(fam);
  const alerts = useMemo(() => allergenAlerts({ ingredients, allergenTags, tracesTags }), [ingredients, allergenTags, tracesTags]);
  const decoded = useMemo(() => decodeIngredients(ingredients), [ingredients]);
  const whoFor = (id: string) => members.filter((m) => (m.allergens as string[]).includes(id)).map((m) => m.name);
  // Family allergens first, then any group with something to say; quiet "not found" groups last.
  const order = { present: 0, may_contain: 1, insufficient: 2, not_found: 3 };
  const sorted = [...alerts].sort((a, b) => Number(whoFor(b.id).length > 0) - Number(whoFor(a.id).length > 0) || order[a.state] - order[b.state]);
  const diets = [...new Set(members.map((m) => m.diet).filter((d): d is DietRule => d in { veg: 1, egg: 1, jain: 1, vegan: 1 }))];
  return (
    <Expander label={t("intel.title")} className="mt-6" tone="panel">
      <section aria-labelledby="alg-h">
        <h3 id="alg-h" className="font-extrabold">{t("intel.allergens")}</h3>
        <p className="text-[14px] text-ink-2">{t("intel.never")}</p>
        <ul className="mt-2 grid gap-2">
          {sorted.map((r) => (
            <AlertRow key={r.id} label={t(`fam.allergen.${r.id}`)} r={r} who={whoFor(r.id)} />
          ))}
        </ul>
      </section>
      {diets.length > 0 && (
        <section aria-labelledby="diet-h" className="mt-5">
          <h3 id="diet-h" className="font-extrabold">{t("intel.diet")}</h3>
          <ul className="mt-2 grid gap-2">
            {diets.map((d) => (
              <AlertRow key={d} label={t(`fam.diet.${d}`)} r={dietAlert(d, ingredients)} who={members.filter((m) => m.diet === d).map((m) => m.name)} />
            ))}
          </ul>
          <p className="mt-1 text-[13px] text-ink-3">{t("intel.dietNote")}</p>
        </section>
      )}
      <section aria-labelledby="ing-h" className="mt-5">
        <h3 id="ing-h" className="font-extrabold">{t("intel.ingredients")}</h3>
        {!decoded ? (
          <p className="text-ink-2">{t("intel.noIngredients")}</p>
        ) : (
          <>
            <p className="text-[15px]">{t("intel.sugarNames", { n: decoded.sugarNames.length, names: decoded.sugarNames.join(", ") || "—" })}</p>
            <ul className="mt-2 divide-y divide-line">
              {decoded.lines.map((l, i) => (
                <li key={i} className="py-2">
                  <span className="font-bold">{l.text}</span>
                  {l.fn && (
                    <span className="block text-[14px] text-ink-2">
                      {l.ins ? t("intel.insLine", { ins: l.ins, name: l.name ?? "", fn: l.fn }) : t("intel.fnLine", { fn: l.fn })}
                    </span>
                  )}
                </li>
              ))}
            </ul>
          </>
        )}
      </section>
      <p className="mt-4 text-[13px] text-ink-3">
        {t("intel.sources")}{" "}
        {[INS_META, SUGAR_ALIASES_META, DIET_TERMS_META].map((m, i) => (
          <span key={m.id}>
            {i > 0 && " · "}
            <a href={m.sourceUrl} target="_blank" rel="noopener noreferrer" className="underline">
              {m.title}
            </a>{" "}
            ({m.version}, {m.retrievedAt})
          </span>
        ))}
      </p>
    </Expander>
  );
}
