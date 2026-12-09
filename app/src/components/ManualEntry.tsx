"use client";
// Manual entry after repeated failure (doc 02 §2, doc 03 §4 C, TC-IQ-09). Values saved with source user_entry.
import { decimalInput, implausible, nameInput } from "@/lib/inputRules";
import { useState } from "react";
import type { ProductInfo } from "@/contracts";
import { t } from "@/lib/i18n";
import { UNIT_WHITELIST } from "@/nutrition/validate";
import { BASES, NUTRIENT_IDS, type Basis, type DeclaredUnit, type NutrientId } from "@/types/nutrition";
import { Alert, Button } from "./ui";

export interface ManualPayload {
  product: ProductInfo;
  nutrients: { nutrientId: NutrientId; printedName: string; declaredValue: string; declaredUnit: DeclaredUnit; basis: Basis }[];
}

type Row = { nutrientId: NutrientId; value: string; unit: DeclaredUnit; basis: Basis };
const dec = /^\d+(\.\d+)?$/;

export function ManualEntry({ onSubmit, onCancel }: { onSubmit: (p: ManualPayload) => Promise<void>; onCancel: () => void }) {
  const [name, setName] = useState("");
  const [servingQty, setServingQty] = useState("");
  const [servingUnit, setServingUnit] = useState<"g" | "ml">("g");
  const [netQty, setNetQty] = useState("");
  const [rows, setRows] = useState<Row[]>([{ nutrientId: "total_sugars", value: "", unit: "g", basis: "per_100g" }]);
  const [error, setError] = useState(false);
  const [busy, setBusy] = useState(false);

  const set = (i: number, patch: Partial<Row>) => setRows((rs) => rs.map((r, j) => (j === i ? { ...r, ...patch } : r)));

  async function submit() {
    const filled = rows.filter((r) => r.value.trim() !== "");
    if (!filled.length || filled.some((r) => !dec.test(r.value.trim()) || implausible(r.value.trim(), r.unit, r.basis)) || (servingQty && !dec.test(servingQty)) || (netQty && !dec.test(netQty))) {
      setError(true);
      return;
    }
    setBusy(true);
    try {
      await onSubmit({
        product: {
          name: name.trim() || null,
          brand: null,
          variant: null,
          netQty: netQty || null,
          netUnit: netQty ? servingUnit : null,
          servingQty: servingQty || null,
          servingUnit: servingQty ? servingUnit : null,
          piecesPerServing: null,
          fssaiLicence: null,
        },
        nutrients: filled.map((r) => ({
          nutrientId: r.nutrientId,
          printedName: t(`nutrient.${r.nutrientId}`),
          declaredValue: r.value.trim(),
          declaredUnit: r.unit,
          basis: r.basis,
        })),
      });
    } catch {
      setError(true);
    } finally {
      setBusy(false);
    }
  }

  const field = "mt-1 block min-h-11 w-full rounded-xl border border-line bg-surface px-2";
  return (
    <section className="mt-4 space-y-3">
      <h2 className="text-lg font-semibold">{t("scan.manualTitle")}</h2>
      {error && <Alert>{t("app.errorGeneric")}</Alert>}
      <label className="block text-sm">
        {t("scan.product")}
        <input className={field} value={name} onChange={(e) => setName(nameInput(e.target.value, 200))} maxLength={200} />
      </label>
      <div className="grid grid-cols-3 gap-2 text-sm">
        <label className="col-span-1">
          {t("basis.per_serving_short")}
          <input className={field} inputMode="decimal" value={servingQty} onChange={(e) => setServingQty(decimalInput(e.target.value))} />
        </label>
        <label className="col-span-1">
          unit
          <select className={field} value={servingUnit} onChange={(e) => setServingUnit(e.target.value as "g" | "ml")}>
            <option>g</option>
            <option>ml</option>
          </select>
        </label>
        <label className="col-span-1">
          {t("family.wholePack")}
          <input className={field} inputMode="decimal" value={netQty} onChange={(e) => setNetQty(decimalInput(e.target.value))} />
        </label>
      </div>
      {rows.map((r, i) => (
        <div key={i} className="grid grid-cols-2 gap-2 rounded-xl border border-line bg-surface p-2 text-sm">
          <select className={field} value={r.nutrientId} onChange={(e) => set(i, { nutrientId: e.target.value as NutrientId, unit: UNIT_WHITELIST[e.target.value as NutrientId][0] })} aria-label={t("stitchx.fieldNutrient")}>
            {NUTRIENT_IDS.map((id) => (
              <option key={id} value={id}>
                {t(`nutrient.${id}`)}
              </option>
            ))}
          </select>
          <input className={field} inputMode="decimal" value={r.value} onChange={(e) => set(i, { value: decimalInput(e.target.value, 5, 3) })} aria-label={t("stitchx.fieldValue")} />
          <select className={field} value={r.unit} onChange={(e) => set(i, { unit: e.target.value as DeclaredUnit })} aria-label={t("stitchx.fieldUnit")}>
            {UNIT_WHITELIST[r.nutrientId].map((u) => (
              <option key={u}>{u}</option>
            ))}
          </select>
          <select className={field} value={r.basis} onChange={(e) => set(i, { basis: e.target.value as Basis })} aria-label={t("stitchx.fieldBasis")}>
            {BASES.map((b) => (
              <option key={b} value={b}>
                {t(`basis.${b === "per_serving" ? "per_serving_short" : b}`)}
              </option>
            ))}
          </select>
        </div>
      ))}
      <Button variant="ghost" onClick={() => setRows((rs) => [...rs, { nutrientId: "sodium", value: "", unit: "mg", basis: "per_100g" }])}>
        + {t("scan.addRow")}
      </Button>
      <div className="flex gap-2">
        <Button onClick={submit} disabled={busy}>
          {t("scan.save")}
        </Button>
        <Button variant="ghost" onClick={onCancel}>
          {t("scan.cancel")}
        </Button>
      </div>
    </section>
  );
}
