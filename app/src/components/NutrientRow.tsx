"use client";
// One Scan & Confirm row: printed name, value + unit + basis, source, state chip; tap to correct (doc 02 §2).
import { useState } from "react";
import { t } from "@/lib/i18n";
import { basisLabel, printedLine, sourceLabel } from "@/lib/labels";
import { UNIT_WHITELIST } from "@/nutrition/validate";
import { BASES, type Basis, type DeclaredUnit, type NutrientRecord } from "@/types/nutrition";
import { IconCheck, IconPencil } from "./icons";
import { Button, StateChip, Tag } from "./ui";

export interface Correction {
  declaredValue: string | null;
  declaredUnit: DeclaredUnit | null;
  basis: Basis | null;
}

export function NutrientRow({ r, onSave, onConfirm }: { r: NutrientRecord; onSave: (c: Correction) => Promise<void> | void; onConfirm: () => void }) {
  const [editing, setEditing] = useState(false);
  const [value, setValue] = useState(r.declaredValue ?? "");
  const [unit, setUnit] = useState<DeclaredUnit>(r.declaredUnit ?? UNIT_WHITELIST[r.nutrientId][0]);
  const [basis, setBasis] = useState<Basis>(r.basis ?? "per_100g");
  const [error, setError] = useState<string | null>(null);
  const label = r.printedName;

  async function save() {
    const v = value.trim();
    if (v !== "" && !/^\d+(\.\d+)?$/.test(v)) {
      setError(t("scan.edit"));
      return;
    }
    await onSave({ declaredValue: v === "" ? null : v, declaredUnit: v === "" ? null : unit, basis });
    setEditing(false);
  }

  return (
    <li className="border-b border-hair px-4 py-3 last:border-0">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="text-[17px] font-bold">{label}</div>
          {r.declaredValue === null ? (
            <div className="text-ink-2">{printedLine(r)}</div>
          ) : (
            <div className="flex flex-wrap items-baseline gap-x-2">
              <span className="num whitespace-nowrap text-xl font-extrabold">
                {r.declaredValue} {r.declaredUnit}
              </span>
              <span className="whitespace-nowrap text-[14px] text-ink-2">{basisLabel(r)}</span>
            </div>
          )}
          <div className="mt-1 flex flex-wrap items-center gap-2 text-[13px] text-ink-3">
            {r.declaredValue !== null && <Tag>{t("family.printed")}</Tag>}
            <span>{sourceLabel(r.source)}</span>
          </div>
        </div>
        <StateChip state={r.extractionState} />
      </div>

      {r.extractionState === "not_readable" && !editing && (
        <p className="mt-2 text-sm text-ink-2">
          {t("scan.retakeToFill")} ·{" "}
          <button type="button" className="min-h-11 underline" onClick={() => setEditing(true)}>
            {t("scan.enterThisManually")}
          </button>
        </p>
      )}

      {!editing && r.extractionState !== "not_readable" && r.extractionState !== "not_declared" && (
        <div className="mt-2 flex gap-2">
          {r.extractionState === "awaiting_confirmation" && (
            <Button variant="secondary" onClick={onConfirm} aria-label={`${t("scan.confirm")} ${label}`} className="min-h-11 py-1 text-[15px]">
              <IconCheck size={18} />
              {t("scan.confirm")}
            </Button>
          )}
          <Button variant="ghost" onClick={() => setEditing(true)} aria-label={`${t("scan.edit")} ${label}`} className="min-h-11 py-1 text-[15px]">
            <IconPencil size={16} />
            {t("scan.edit")}
          </Button>
        </div>
      )}

      {editing && (
        <div className="mt-3 grid grid-cols-3 gap-2">
          <label className="col-span-3 text-sm">
            {label}
            <input
              inputMode="decimal"
              value={value}
              onChange={(e) => setValue(e.target.value)}
              className="mt-1 block min-h-11 w-full rounded-xl border-2 border-ink px-2 text-base tabular-nums"
              aria-invalid={Boolean(error)}
            />
          </label>
          <select value={unit} onChange={(e) => setUnit(e.target.value as DeclaredUnit)} className="min-h-11 rounded-xl border-2 border-ink px-1" aria-label="unit">
            {UNIT_WHITELIST[r.nutrientId].map((u) => (
              <option key={u}>{u}</option>
            ))}
          </select>
          <select value={basis} onChange={(e) => setBasis(e.target.value as Basis)} className="col-span-2 min-h-11 rounded-xl border-2 border-ink px-1" aria-label="basis">
            {BASES.map((b) => (
              <option key={b} value={b}>
                {t(`basis.${b === "per_serving" ? "per_serving_short" : b}`)}
              </option>
            ))}
          </select>
          <div className="col-span-3 flex gap-2">
            <Button onClick={save}>{t("scan.save")}</Button>
            <Button variant="ghost" onClick={() => setEditing(false)}>
              {t("scan.cancel")}
            </Button>
          </div>
        </div>
      )}
    </li>
  );
}
