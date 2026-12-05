"use client";
// One Family Lens row + "How was this calculated?" as a living equation (doc 02 §3 items 1–5, TC-PROV-03).
import { t } from "@/lib/i18n";
import { basisLabel, portionLabel, sourceLabel } from "@/lib/labels";
import type { LensRow } from "@/nutrition/familyLens";
import type { Portion } from "@/types/nutrition";
import { useId, useState } from "react";
import { IconChevron } from "./icons";
import { AnimatedNumber, EvidenceStamp, Tag } from "./ui";

/** "24.5 × 1 × 30 ÷ 100" → numbers as chips, operators between; tokens rise in sequence when opened. */
function Equation({ expression, unrounded, display }: { expression: string; unrounded: string | null; display: string }) {
  const tokens = expression.split(" ").filter(Boolean);
  const all = [...tokens, "=", unrounded ?? "", "→", display];
  return (
    <p className="flex flex-wrap items-center gap-1.5 text-lg" aria-label={`${expression} = ${unrounded} → ${display}`}>
      {all.map((tok, i) => {
        const op = ["×", "÷", "=", "→"].includes(tok);
        const last = i === all.length - 1;
        return (
          <span
            key={i}
            className={`rise num ${op ? "px-0.5 text-ink-3" : last ? "rounded-lg border-2 border-ink bg-turmeric px-2 py-0.5 font-extrabold" : "rounded-lg border-[1.5px] border-ink bg-paper px-2 py-0.5 font-bold"}`}
            style={{ animationDelay: `${i * 70}ms` }}
            aria-hidden="true"
          >
            {tok}
          </span>
        );
      })}
    </p>
  );
}

export function LensRowView({ row, portion, servingQty, servingUnit }: { row: LensRow; portion: Portion; servingQty: string | null; servingUnit: "g" | "ml" | null }) {
  const p = row.provenance;
  const calculated = row.kind === "calculated";
  const [open, setOpen] = useState(false);
  const id = useId();
  const head = (
    <>
      <span className="flex min-w-0 items-center gap-2">
        <span className="font-bold">{t(`nutrient.${row.nutrientId}`)}</span>
        {calculated && <Tag>{t("family.calculated")}</Tag>}
      </span>
      <span className="flex items-center gap-2 text-right">
        <span>
          {calculated ? <AnimatedNumber value={row.display} className="text-xl font-extrabold" /> : <span className="text-ink-2">{row.display}</span>}
          {row.converted && (
            <span className="block text-[13px] text-ink-3">
              {row.converted.display} · {t("family.converted")}
            </span>
          )}
        </span>
        {calculated && <IconChevron size={18} className={`shrink-0 transition-transform duration-200 ${open ? "rotate-90" : ""}`} />}
      </span>
    </>
  );
  return (
    <li className="border-b border-hair last:border-0">
      {calculated ? (
        <button
          type="button"
          aria-expanded={open}
          aria-controls={id}
          aria-label={`${t(`nutrient.${row.nutrientId}`)} ${row.display}: ${t("family.howCalculated")}`}
          onClick={() => setOpen((o) => !o)}
          className="pressable flex min-h-14 w-full items-center justify-between gap-3 py-2 text-left"
        >
          {head}
        </button>
      ) : (
        <div className="flex min-h-14 items-center justify-between gap-3 py-2">{head}</div>
      )}
      {row.percentOfTarget && (
        <p className="-mt-1 pb-2 text-[13px] text-ink-2">
          {t("family.ofTarget", { pct: row.percentOfTarget })} · {t("family.ownTarget")}
        </p>
      )}
      {calculated && open && (
        <div id={id} className="rise mb-3 rounded-xl border-2 border-ink bg-paper p-3 text-[15px]">
          <p className="mb-2 font-extrabold">{t("family.howCalculated")}</p>
          <ol className="space-y-3">
            <li>
              <div className="text-[13px] font-bold uppercase tracking-[0.06em] text-ink-3">1 · {t("family.howPrinted")}</div>
              <div className="num font-bold">
                {p.printed.value} {p.printed.unit} {basisLabel({ basis: p.printed.basis, servingQty, servingUnit })} <Tag>{t("family.printed")}</Tag>
              </div>
            </li>
            <li>
              <div className="text-[13px] font-bold uppercase tracking-[0.06em] text-ink-3">2 · {t("family.howPortion")}</div>
              <div className="font-bold">{portionLabel(portion)}</div>
            </li>
            <li>
              <div className="text-[13px] font-bold uppercase tracking-[0.06em] text-ink-3">
                3 · {t("family.howFormula")} → 4 · {t("family.howResult")}
              </div>
              <Equation expression={p.expression ?? ""} unrounded={row.unrounded} display={row.display} />
              <div className="mt-1 text-[13px] text-ink-3">{t("family.formulaNote", { id: `${p.formulaVersion} · ${p.formulaId}` })}</div>
              {row.converted && (
                <div className="mt-1 text-[13px] text-ink-2">
                  {row.converted.expression} = {row.converted.unrounded} → {row.converted.display} ({t("family.converted")})
                </div>
              )}
            </li>
            <li>
              <div className="text-[13px] font-bold uppercase tracking-[0.06em] text-ink-3">5 · {t("family.howSource")}</div>
              <div className="mt-1 flex flex-wrap items-center gap-2">
                <span>{sourceLabel(p.source)}</span>
                <EvidenceStamp status={p.evidenceStatus} />
                <span className="text-ink-3">{t(`state.${p.extractionState}`)}</span>
              </div>
            </li>
          </ol>
        </div>
      )}
    </li>
  );
}
