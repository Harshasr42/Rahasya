"use client";
// One Family Lens row + "How was this calculated?" as a living equation (doc 02 §3 items 1–5, TC-PROV-03).
import { t } from "@/lib/i18n";
import { basisLabel, portionLabel, sourceLabel } from "@/lib/labels";
import type { LensRow } from "@/nutrition/familyLens";
import type { Portion } from "@/types/nutrition";
import { useId, useState } from "react";
import { IconChevron } from "./icons";
import { AnimatedNumber, EvidenceStamp, Tag } from "./ui";
import { nutrientName } from "./stitchKit";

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
            className={`rise num ${op ? "px-0.5 text-ink-3" : last ? "rounded-lg border border-line bg-primary px-2 py-0.5 font-extrabold" : "rounded-lg border border-line-strong bg-bg px-2 py-0.5 font-bold"}`}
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

export function LensRowView({ row, portion, servingQty, servingUnit, stitch = false, approx, note }: { row: LensRow; portion: Portion; servingQty: string | null; servingUnit: "g" | "ml" | null; stitch?: boolean; /** Shown instead of the exact figure: an estimate with its range. */ approx?: string; /** Where this value comes from, when the list mixes sources. */ note?: string }) {
  const p = row.provenance;
  const calculated = row.kind === "calculated";
  const [open, setOpen] = useState(false);
  const id = useId();
  // Stitch "Nutrition in your portion" row: name left, big number + small unit right; unavailable is a grey pill.
  const display = approx ?? row.display;
  const cut = display.lastIndexOf(" ");
  const stitchHead = (
    <>
      <span className="min-w-0 font-body text-body-md font-medium text-on-surface">
        {nutrientName(row.nutrientId)}
        {note && <span className="block text-body-sm font-normal text-on-surface-variant">{note}</span>}
      </span>
      {calculated ? (
        <span className="font-headline text-title-md text-on-surface tabular-nums text-right">
          {cut > 0 ? display.slice(0, cut) : display} {cut > 0 && <span className="font-body text-body-sm text-on-surface-variant">{display.slice(cut + 1)}</span>}
        </span>
      ) : (
        <span className="px-gutter-sm py-gutter-xs rounded-full bg-surface-container-low font-label text-label-sm text-on-surface-variant text-right">{row.display}</span>
      )}
    </>
  );
  const head = stitch ? (
    stitchHead
  ) : (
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
    <li data-nutrient={row.nutrientId} className={stitch ? "px-gutter-lg" : "border-b border-line last:border-0"}>
      {calculated ? (
        <button
          type="button"
          aria-expanded={open}
          aria-controls={id}
          aria-label={`${t(`nutrient.${row.nutrientId}`)} ${display}: ${t("family.howCalculated")}`}
          onClick={() => setOpen((o) => !o)}
          className={stitch ? "w-full flex items-center justify-between gap-gutter-sm py-gutter-md text-left" : "pressable flex min-h-14 w-full items-center justify-between gap-3 py-2 text-left"}
        >
          {head}
        </button>
      ) : (
        <div className={stitch ? "flex items-center justify-between gap-gutter-sm py-gutter-md" : "flex min-h-14 items-center justify-between gap-3 py-2"}>{head}</div>
      )}
      {row.percentOfTarget && (
        <p className="-mt-1 pb-2 text-[13px] text-ink-2">
          {t("family.ofTarget", { pct: row.percentOfTarget })} · {t("family.ownTarget")}
        </p>
      )}
      {calculated && open && (
        <div id={id} className="rise mb-3 rounded-xl border border-line bg-bg p-3 text-[15px]">
          <p className="mb-2 font-extrabold">{t("family.howCalculated")}</p>
          <ol className="space-y-3">
            <li>
              <div className="text-[13px] font-bold uppercase tracking-[0.06em] text-ink-3">1 · {t(p.source === "estimate" ? "capture.howEstimate" : "family.howPrinted")}</div>
              <div className="num font-bold">
                {p.printed.value} {p.printed.unit} {basisLabel({ basis: p.printed.basis, servingQty, servingUnit })} {p.source !== "estimate" && <Tag>{t("family.printed")}</Tag>}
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
