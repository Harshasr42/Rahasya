"use client";
// Rahasya Connect panel — doc 04 §8, doc 02 §5 (T-38). One step per sheet, Cancel on every step.
// Preference vs concern gate first; summary built client-side and never stored; strongest state "Portal opened".
import { apiUrl } from "@/lib/apiUrl";
import { bearer } from "@/lib/browser";
import { useEffect, useRef, useState } from "react";
import { templateDraft } from "@/nutrition/concernDraft";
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
  preset,
}: {
  scan: { product: ProductInfo; nutrients: NutrientRecord[] };
  onClose: () => void;
  onPreference: () => void;
  /** A concern already known (e.g. a claim that does not match the label): opens at its explanation, text pre-filled and editable. */
  preset?: { category: RahasyaCategory; description: string };
}) {
  const [step, setStep] = useState<RahasyaStep>(preset ? "explain" : "gate");
  const [category, setCategory] = useState<RahasyaCategory | null>(preset?.category ?? null);
  const [user, setUser] = useState<UserProvided>(preset ? { description: preset.description.slice(0, 600) } : {});
  const [copied, setCopied] = useState(false);
  const [preference, setPreference] = useState(false);
  // Evidence photos: object URLs in this tab's memory only; never uploaded, released on close.
  const [photos, setPhotos] = useState<{ url: string; name: string }[]>([]);
  const photoRef = useRef(photos);
  useEffect(() => {
    photoRef.current = photos;
  }, [photos]);
  useEffect(() => () => photoRef.current.forEach((p) => URL.revokeObjectURL(p.url)), []);
  const [draft, setDraft] = useState<{ text: string; source: "ai" | "template" } | null>(null);
  const [drafting, setDrafting] = useState(false);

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

  async function makeDraft() {
    if (!category) return;
    const facts = summary.split("\n").slice(2).filter(Boolean);
    const input = { facts, userText: user.description ?? "", categoryLabel: t(`rahasya.cat.${category}`) };
    setDrafting(true);
    try {
      const r = await fetch(apiUrl("/api/ai/concern-draft"), { method: "POST", headers: { "Content-Type": "application/json", ...(await bearer()) }, body: JSON.stringify({ ...input, notAvailable: t("rahasya.notAvailable") }) });
      const b = (await r.json()) as { draft?: string; source?: "ai" | "template" };
      if (!r.ok || typeof b.draft !== "string") throw new Error("draft");
      setDraft({ text: b.draft, source: b.source === "ai" ? "ai" : "template" });
    } catch {
      setDraft({ text: templateDraft(input, t("rahasya.notAvailable")), source: "template" });
    } finally {
      setDrafting(false);
    }
  }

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
            <label className="block text-sm">
              {t("rahasya.photos")}
              <input
                type="file"
                accept="image/*"
                multiple
                className="mt-1 block w-full text-sm"
                onChange={(e) => {
                  const files = [...(e.target.files ?? [])].filter((f) => f.type.startsWith("image/")).slice(0, 4 - photos.length);
                  setPhotos((p) => [...p, ...files.map((f) => ({ url: URL.createObjectURL(f), name: f.name.slice(0, 60) }))]);
                  e.target.value = "";
                }}
              />
            </label>
            <p className="text-[13px] text-ink-3">{t("rahasya.photosNote")}</p>
            {photos.length > 0 && (
              <ul className="flex flex-wrap gap-2">
                {photos.map((p, i) => (
                  <li key={p.url} className="relative">
                    {/* eslint-disable-next-line @next/next/no-img-element -- local object URL, never uploaded */}
                    <img src={p.url} alt={p.name} className="size-20 rounded-lg border border-line object-cover" />
                    <button type="button" aria-label={t("rahasya.photoRemove", { n: i + 1 })} className="absolute -right-2 -top-2 grid size-8 place-items-center rounded-full border border-line bg-surface text-sm" onClick={() => (URL.revokeObjectURL(p.url), setPhotos((ps) => ps.filter((x) => x.url !== p.url)))}>
                      ×
                    </button>
                  </li>
                ))}
              </ul>
            )}
            <pre className="label-rule whitespace-pre-wrap rounded-b-xl border border-t-[6px] border-line-strong bg-surface p-3 font-[family-name:var(--font-sans)] text-[15px] leading-relaxed">{summary}</pre>
            <Button variant="secondary" onClick={makeDraft} disabled={drafting}>
              {t(drafting ? "rahasya.draftMaking" : "rahasya.draftMake")}
            </Button>
            {draft && (
              <label className="block text-sm">
                <span className="font-bold">{t("rahasya.draftLabel")}</span>
                <span className="block text-[13px] text-ink-3">{t(draft.source === "ai" ? "rahasya.draftAi" : "rahasya.draftTemplate")}</span>
                <textarea className={`${field} min-h-48 py-2`} maxLength={1500} value={draft.text} onChange={(e) => setDraft({ ...draft, text: e.target.value })} />
              </label>
            )}
            <div className="flex flex-wrap gap-2">
              <Button
                variant="secondary"
                onClick={async () => {
                  try {
                    await navigator.clipboard.writeText(draft?.text ?? summary);
                    setCopied(true);
                  } catch {
                    setCopied(false);
                  }
                }}
              >
                {copied ? t("rahasya.copied") : t(draft ? "rahasya.copyDraft" : "rahasya.copy")}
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
              className="pressable flex min-h-14 items-center justify-center gap-2 rounded-2xl border border-line bg-primary px-4 py-2 text-lg font-extrabold text-on-primary"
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
