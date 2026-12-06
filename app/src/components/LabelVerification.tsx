"use client";
// Smart Label Verification dashboard: the community record vs YOUR packet photo, field by field. Fields that agree
// are verified quietly; only fields that need attention are shown up front, with the choice to use the packet value
// or keep the database value. Edit and retake use the existing review list and retake button. Nothing is certified:
// "verified" means the two sources agree; a packet value the user confirms is "checked against the packet".
import { useMemo, useState } from "react";
import { Button, Expander } from "./ui";
import { IconCheck } from "./icons";
import type { CurrentProduct, Verification } from "./AppState";
import { t } from "@/lib/i18n";
import { assessmentNutrients, needsAttention, summarise, verifyLabel, type Decision, type FieldResult, type VerifyStatus } from "@/nutrition/labelVerify";
import { ESSENTIALS } from "@/nutrition/essentials";
import type { NutrientRecord } from "@/types/nutrition";

const TONE: Record<VerifyStatus, string> = {
  VERIFIED: "bg-ok-wash text-ok border-ok",
  NEEDS_REVIEW: "bg-caution-wash text-caution border-caution",
  USER_VERIFICATION_REQUIRED: "bg-danger-wash text-danger border-danger",
  NOT_AVAILABLE: "bg-muted text-ink-2 border-line-strong",
  NOT_APPLICABLE: "bg-muted text-ink-2 border-line-strong",
};
const fieldLabel = (r: FieldResult) => (r.nutrientId ? t(`nutrient.${r.nutrientId}`) : t(`verify.field.${r.field}`));

export function StatusBadge({ status }: { status: VerifyStatus }) {
  return <span className={`inline-flex whitespace-nowrap rounded-full border px-2 py-0.5 text-[12px] font-bold ${TONE[status]}`}>{t(`verify.status.${status}`)}</span>;
}

export function VerificationTable({ rows }: { rows: FieldResult[] }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[34rem] text-left text-[14px]">
        <thead className="text-[12px] uppercase tracking-[0.04em] text-ink-3">
          <tr>
            <th className="py-1.5 pr-2 font-bold">{t("verify.col.field")}</th>
            <th className="py-1.5 pr-2 font-bold">{t("verify.col.database")}</th>
            <th className="py-1.5 pr-2 font-bold">{t("verify.col.packet")}</th>
            <th className="py-1.5 font-bold">{t("verify.col.status")}</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-line">
          {rows.map((r) => (
            <tr key={r.field}>
              <td className="py-2 pr-2 font-semibold">{fieldLabel(r)}</td>
              <td className="max-w-[14rem] truncate py-2 pr-2" title={r.db ?? undefined}>
                {r.db ?? <span className="text-ink-3">{t("verify.none")}</span>}
              </td>
              <td className="max-w-[14rem] truncate py-2 pr-2" title={r.label ?? undefined}>
                {r.label ?? <span className="text-ink-3">{t("verify.none")}</span>}
              </td>
              <td className="py-2">
                <StatusBadge status={r.status} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function LabelVerification({
  reference,
  label,
  onConfirm,
  onRetake,
  onDone,
}: {
  reference: CurrentProduct;
  label: CurrentProduct;
  onConfirm: (rows: NutrientRecord[]) => Promise<void>;
  onRetake: () => void;
  onDone: (product: CurrentProduct) => void;
}) {
  const [decisions, setDecisions] = useState<Partial<Record<string, Decision>>>({});
  const results = useMemo(
    () =>
      verifyLabel(
        { product: reference.product, nutrients: reference.nutrients, ingredients: reference.ingredients, allergenTags: reference.allergenTags },
        { product: label.product, nutrients: label.nutrients },
      ),
    [reference, label],
  );
  const s = summarise(results);
  const attention = results.filter(needsAttention).sort((a, b) => (a.status === b.status ? 0 : a.status === "USER_VERIFICATION_REQUIRED" ? -1 : 1));
  const rest = results.filter((r) => !needsAttention(r));
  const open = attention.filter((r) => r.kind === "nutrient" && r.status === "USER_VERIFICATION_REQUIRED" && !decisions[r.field]).length;

  async function choose(r: FieldResult, d: Decision) {
    if (d === "packet" && r.nutrientId) {
      const rec = label.nutrients.find((n) => n.nutrientId === r.nutrientId && n.declaredValue !== null);
      if (rec && rec.extractionState !== "user_confirmed" && rec.extractionState !== "corrected_by_user") await onConfirm([rec]);
    }
    setDecisions((x) => ({ ...x, [r.field]: d }));
  }

  function finish() {
    const nutrients = assessmentNutrients(results, reference.nutrients, label.nutrients, decisions);
    const verification: Verification = {
      checkedAt: new Date().toISOString(),
      labelScanId: label.scanId,
      fields: results,
      decisions,
      databaseNutrients: reference.nutrients,
    };
    onDone({
      ...reference,
      nutrients,
      missingEssentials: ESSENTIALS.filter((id) => !nutrients.some((n) => n.nutrientId === id && n.declaredValue !== null)),
      verification,
    });
  }

  return (
    <section aria-labelledby="verify-h" className="rise mb-4 rounded-2xl border border-line bg-surface p-4 shadow-[var(--shadow-soft)]">
      <h2 id="verify-h" className="text-xl font-semibold">
        {t("verify.title")}
      </h2>
      <p className="mt-1 text-[14px] text-ink-2">{t("verify.lead")}</p>
      <ul className="mt-3 flex flex-wrap gap-2 text-[13px] font-bold" aria-label={t("verify.summary")}>
        <li className={`rounded-full border px-2.5 py-0.5 ${TONE.VERIFIED}`}>{t("verify.count.verified", { n: s.verified })}</li>
        <li className={`rounded-full border px-2.5 py-0.5 ${TONE.NEEDS_REVIEW}`}>{t("verify.count.review", { n: s.review })}</li>
        <li className={`rounded-full border px-2.5 py-0.5 ${TONE.USER_VERIFICATION_REQUIRED}`}>{t("verify.count.required", { n: s.required })}</li>
        <li className={`rounded-full border px-2.5 py-0.5 ${TONE.NOT_AVAILABLE}`}>{t("verify.count.na", { n: s.notAvailable })}</li>
      </ul>

      {attention.length === 0 ? (
        <p role="status" className="mt-3 flex items-center gap-2 font-semibold text-ok">
          <IconCheck size={18} /> {t("verify.allGood")}
        </p>
      ) : (
        <ul className="mt-3 space-y-2">
          {attention.map((r) => (
            <li key={r.field} className="rounded-xl border border-line p-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-semibold">{fieldLabel(r)}</span>
                <StatusBadge status={r.status} />
              </div>
              <dl className="mt-1.5 grid grid-cols-[auto_1fr] gap-x-3 text-[14px]">
                <dt className="text-ink-3">{t("verify.col.database")}</dt>
                <dd className="break-words">{r.db ?? t("verify.none")}</dd>
                <dt className="text-ink-3">{t("verify.col.packet")}</dt>
                <dd className="break-words font-semibold">{r.label ?? t("verify.none")}</dd>
              </dl>
              {r.reasons.length > 0 && <p className="mt-1 text-[13px] text-ink-2">{r.reasons.map((x) => t(`verify.reason.${x.split(":")[0]}`, { list: x.split(":")[1] ?? "" })).filter(Boolean).join(" ")}</p>}
              {r.kind === "nutrient" && (
                <div className="mt-2 flex flex-wrap gap-2" role="radiogroup" aria-label={t("verify.choose", { field: fieldLabel(r) })}>
                  {(["packet", "database"] as const).map((d) => (
                    <button
                      key={d}
                      type="button"
                      role="radio"
                      aria-checked={decisions[r.field] === d}
                      disabled={d === "packet" ? !r.label : !r.db}
                      onClick={() => choose(r, d)}
                      className={`pressable min-h-10 rounded-full border px-3 text-[13px] font-bold disabled:opacity-40 ${decisions[r.field] === d ? "border-primary bg-primary text-on-primary" : "border-line-strong bg-surface"}`}
                    >
                      {t(d === "packet" ? "verify.usePacket" : "verify.keepDatabase")}
                    </button>
                  ))}
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
      <p className="mt-2 text-[13px] text-ink-3">{t("verify.editHint")}</p>

      {rest.length > 0 && (
        <Expander label={t("verify.seeAll", { n: results.length })} className="mt-2">
          <VerificationTable rows={results} />
        </Expander>
      )}

      {open > 0 && <p className="mt-3 text-[14px] font-semibold text-danger">{t("verify.unresolved", { n: open })}</p>}
      <div className="mt-3 flex flex-wrap gap-2">
        <Button onClick={finish}>{t("verify.done")}</Button>
        <Button variant="ghost" onClick={onRetake}>
          {t("scan.retake")}
        </Button>
      </div>
      <p className="mt-2 text-[12px] text-ink-3">{t("verify.honest")}</p>
    </section>
  );
}
