"use client";
// Rahasya Connect panel — doc 04 §8, doc 02 §5 (T-38). One step per sheet, Cancel on every step.
// Preference vs concern gate first; summary built client-side and never stored; strongest state "Portal opened".
import { useState } from "react";
import type { ProductInfo } from "@/contracts";
import type { NutrientRecord } from "@/types/nutrition";
import { t, tList } from "@/lib/i18n";
import { buildSummary, RAHASYA_CATEGORIES, RAHASYA_STEPS, type RahasyaCategory, type RahasyaStep, type UserProvided } from "@/nutrition/rahasya";
import { FSSAI_PORTAL } from "./ConcernLink";
import { Button, Sheet } from "./ui";

export function RahasyaConnect({
  scan,
  onClose,
  onPreference,
}: {
  scan: { product: ProductInfo; nutrients: NutrientRecord[] };
  onClose: () => void;
  onPreference: () => void;
}) {
  const [step, setStep] = useState<RahasyaStep>("gate");
  const [category, setCategory] = useState<RahasyaCategory | null>(null);
  const [user, setUser] = useState<UserProvided>({});
  const [copied, setCopied] = useState(false);
  const [preference, setPreference] = useState(false);

  // Product fields count only once every value-bearing row is confirmed or corrected by the user.
  const productConfirmed = scan.nutrients.length > 0 && scan.nutrients.every((n) => n.declaredValue === null || n.extractionState === "user_confirmed" || n.extractionState === "corrected_by_user");

  const summary = category
    ? buildSummary({
        category,
        categoryLabel: t(`rahasya.cat.${category}`),
        product: scan.product,
        productConfirmed,
        user,
        notAvailable: t("rahasya.notAvailable"),
        labels: {
          product: t("scan.product"),
          variant: t("rahasya.variant"),
          brand: t("rahasya.brand"),
          licence: t("rahasya.licence"),
          batch: t("rahasya.batch"),
          mfgDate: t("rahasya.mfgDate"),
          expiryDate: t("rahasya.expiryDate"),
          purchasePlace: t("rahasya.purchasePlace"),
          purchaseDate: t("rahasya.purchaseDate"),
          describe: t("rahasya.describe"),
        },
      })
    : "";

  const cancel = (
    <Button variant="ghost" onClick={onClose}>
      {t("rahasya.cancel")}
    </Button>
  );
  const field = "mt-1 block min-h-11 w-full rounded-xl border border-line bg-surface px-2";

  return (
    <Sheet title={t("rahasya.reportConcern")} onClose={onClose}>
      <ol className="mb-4 grid grid-cols-7 gap-1" aria-label={t("rahasya.progress", { n: RAHASYA_STEPS.indexOf(step) + 1, total: RAHASYA_STEPS.length })}>
        {RAHASYA_STEPS.map((s, i) => (
          <li key={s} className={`h-1.5 rounded-full transition-colors duration-300 ${i < RAHASYA_STEPS.indexOf(step) ? "bg-ink" : i === RAHASYA_STEPS.indexOf(step) ? "bg-primary" : "bg-line"}`} />
        ))}
      </ol>
      <p className="-mt-2 mb-3 text-[13px] font-bold text-ink-3">{t("rahasya.progress", { n: RAHASYA_STEPS.indexOf(step) + 1, total: RAHASYA_STEPS.length })}</p>
      <div key={step} className="rise space-y-3">
        {step === "gate" && !preference && (
          <>
            <p className="font-semibold">{t("rahasya.gateTitle")}</p>
            <Button variant="secondary" className="w-full" onClick={() => setPreference(true)}>
              {t("rahasya.gatePreference")}
            </Button>
            <Button variant="secondary" className="w-full" onClick={() => setStep("category")}>
              {t("rahasya.gateConcern")}
            </Button>
            {cancel}
          </>
        )}
        {step === "gate" && preference && (
          <>
            <p>{t("rahasya.preferenceExplain")}</p>
            <Button className="w-full" onClick={onPreference}>
              {t("nav.choose")}
            </Button>
            {cancel}
          </>
        )}

        {step === "category" && (
          <>
            <p className="font-semibold">{t("rahasya.categoryTitle")}</p>
            <p className="text-sm text-ink-3">{t("rahasya.categoryNote")}</p>
            {RAHASYA_CATEGORIES.map((c) => (
              <Button
                key={c}
                variant="secondary"
                className="w-full text-left"
                onClick={() => {
                  setCategory(c);
                  setStep("explain");
                }}
              >
                {t(`rahasya.cat.${c}`)}
              </Button>
            ))}
            {cancel}
          </>
        )}

        {step === "explain" && category && (
          <>
            <p className="font-semibold">{t(`rahasya.cat.${category}`)}</p>
            <p>{t(`rahasya.explain.${category}`)}</p>
            <div className="flex gap-2">
              <Button onClick={() => setStep("checklist")}>{t("rahasya.next")}</Button>
              {cancel}
            </div>
          </>
        )}

        {step === "checklist" && (
          <>
            <p className="font-semibold">{t("rahasya.checklistTitle")}</p>
            <ul className="list-disc space-y-1 pl-5">
              {tList("rahasya.checklist").map((x) => (
                <li key={x}>{x}</li>
              ))}
            </ul>
            <p className="font-semibold">{t("rahasya.attachOnPortal")}</p>
            <div className="flex gap-2">
              <Button onClick={() => setStep("summary")}>{t("rahasya.next")}</Button>
              {cancel}
            </div>
          </>
        )}

        {step === "summary" && (
          <>
            <p className="font-semibold">{t("rahasya.summaryTitle")}</p>
            <p className="text-sm text-ink-3">{t("rahasya.summaryNote")}</p>
            {(
              [
                ["batch", "rahasya.batch"],
                ["mfgDate", "rahasya.mfgDate"],
                ["expiryDate", "rahasya.expiryDate"],
                ["purchasePlace", "rahasya.purchasePlace"],
                ["purchaseDate", "rahasya.purchaseDate"],
              ] as const
            ).map(([k, label]) => (
              <label key={k} className="block text-sm">
                {t(label)}
                <input className={field} maxLength={100} value={user[k] ?? ""} onChange={(e) => setUser((u) => ({ ...u, [k]: e.target.value }))} />
              </label>
            ))}
            <label className="block text-sm">
              {t("rahasya.describe")}
              <textarea className={`${field} min-h-24 py-2`} maxLength={600} value={user.description ?? ""} onChange={(e) => setUser((u) => ({ ...u, description: e.target.value }))} />
            </label>
            <pre className="label-rule whitespace-pre-wrap rounded-b-xl border border-t-[6px] border-line-strong bg-surface p-3 font-[family-name:var(--font-sans)] text-[15px] leading-relaxed">{summary}</pre>
            <div className="flex flex-wrap gap-2">
              <Button
                variant="secondary"
                onClick={async () => {
                  try {
                    await navigator.clipboard.writeText(summary);
                    setCopied(true);
                  } catch {
                    setCopied(false);
                  }
                }}
              >
                {copied ? t("rahasya.copied") : t("rahasya.copy")}
              </Button>
              <Button onClick={() => setStep("before_link")}>{t("rahasya.next")}</Button>
              {cancel}
            </div>
          </>
        )}

        {step === "before_link" && (
          <>
            <p className="font-semibold">{t("rahasya.beforeLinkTitle")}</p>
            <p>{t("rahasya.landing")}</p>
            <p>{t("rahasya.fboRouting")}</p>
            <p className="font-semibold">{t("rahasya.attachOnPortal")}</p>
            <p>{t("rahasya.noPromise")}</p>
            <p className="text-sm text-ink-2">{t("rahasya.disclaimer")}</p>
            <a
              href={FSSAI_PORTAL}
              target="_blank"
              rel="noopener noreferrer"
              onClick={() => setStep("portal_opened")}
              className="pressable flex min-h-14 items-center justify-center gap-2 rounded-2xl border border-line bg-primary px-4 py-2 text-lg font-extrabold text-ink"
            >
              {t("rahasya.openPortal")} ↗
            </a>
            {cancel}
          </>
        )}

        {step === "portal_opened" && (
          <>
            <p role="status" className="font-semibold">
              {t("rahasya.portalOpened")}
            </p>
            <p className="text-sm text-ink-2">{t("rahasya.disclaimer")}</p>
            <Button variant="secondary" onClick={onClose}>
              {t("profiles.close")}
            </Button>
          </>
        )}
      </div>
    </Sheet>
  );
}
