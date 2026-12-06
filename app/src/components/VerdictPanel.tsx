"use client";
// The deterministic verdict for one comparison: what kind of product, how well the data is checked, which nutrients
// got better / worse / stayed the same, which are not declared, and the plain-language class. Display only.
import { t, tList } from "@/lib/i18n";
import type { Assessment } from "@/nutrition/recommendation";
import type { NutrientRow } from "@/nutrition/multiNutrient";

const name = (id: string) => t(`nutrient.${id}`).toLowerCase();

function reasonText(code: string): string | null {
  if (code.startsWith("missing_")) return t("verdict.reason.missing", { nutrient: name(code.slice(8)) });
  if (code.startsWith("worse_")) return t("verdict.reason.worse", { nutrient: name(code.slice(6)) });
  if (code.startsWith("candidate_also_")) return t("verdict.reason.candidate_also", { group: code.slice(15) });
  if (code.startsWith("original_also_")) return t("verdict.reason.original_also", { group: code.slice(14) });
  const k = `verdict.reason.${code}`;
  const s = t(k);
  return s === k ? null : s;
}

function Group({ label, rows, tone }: { label: string; rows: NutrientRow[]; tone: string }) {
  if (!rows.length) return null;
  return (
    <div className="flex flex-wrap items-baseline gap-x-2 gap-y-1">
      <dt className="eyebrow text-ink-3">{label}</dt>
      <dd className="flex flex-wrap gap-1.5">
        {rows.map((r) => (
          <span key={r.nutrientId} className={`rounded-full px-2.5 py-0.5 text-[13px] font-medium ${tone}`}>
            {t(`nutrient.${r.nutrientId}`)}
          </span>
        ))}
      </dd>
    </div>
  );
}

export function VerdictPanel({ a, unit }: { a: Assessment; unit: string }) {
  const [title, body] = tList(`verdict.class.${a.class}`);
  const e = a.evaluation;
  const reasons = [...new Set([...a.reasons, ...a.comparability.differences])].map(reasonText).filter((x): x is string => !!x);
  return (
    <section aria-labelledby="verdict-h" className="border-b border-line px-4 py-5 sm:px-6" data-verdict={a.class}>
      <p id="verdict-h" className="eyebrow text-primary-ink">{t("verdict.heading")}</p>
      <h3 className="mt-1.5 text-2xl sm:text-3xl">{title}</h3>
      <p className="mt-1 max-w-[60ch] text-[15px] text-ink-2">{body}</p>
      <ul className="mt-3 flex flex-wrap gap-2 text-[13px] font-medium">
        <li className="rounded-full bg-muted px-3 py-1 text-ink-2">{t(`verdict.comparability.${a.comparability.status}`)}</li>
        <li className="rounded-full bg-muted px-3 py-1 text-ink-2">{t(`verdict.validation.${a.candidateValidation}`)}</li>
        <li className="rounded-full bg-muted px-3 py-1 text-ink-2">{t("verdict.basis", { unit })}</li>
      </ul>
      <dl className="mt-4 grid gap-2">
        <Group label={t("verdict.improved")} rows={e.improved} tone="bg-ok-wash text-ok" />
        <Group label={t("verdict.worsened")} rows={e.worsened} tone="bg-over-wash text-over" />
        <Group label={t("verdict.similar")} rows={e.similar} tone="bg-muted text-ink-2" />
        <Group label={t("verdict.unknown")} rows={e.unknown} tone="bg-accent-wash text-accent-ink" />
      </dl>
      {reasons.length > 0 && (
        <div className="mt-4">
          <p className="eyebrow text-ink-3">{t("verdict.reasonsTitle")}</p>
          <ul className="mt-1 list-disc space-y-0.5 pl-5 text-[14px] text-ink-2">
            {reasons.map((r) => (
              <li key={r}>{r}</li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
