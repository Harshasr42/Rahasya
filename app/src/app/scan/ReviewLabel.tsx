"use client";
// Review Nutrition Label (Stitch review_nutrition_label/code.html): the captured photo, crop / rotate / zoom, the
// image-quality check (blur and low light only — owner decision G6) and extraction progress / failure / retry.
// Nothing is sent until "Extract Nutrition Information". The dashed frame is a crop guide: no label detection exists,
// so its badge says "Label area", not Stitch's "Detected label area" (TRACEABILITY §Stitch).
import { useRef, useState, type ReactNode } from "react";
import { Sym } from "@/components/ui";
import { Banner, InfoNote, SK } from "@/components/stitchKit";
import type { SlotView } from "@/components/PhotoSlots";
import { coverCrop, nextZoom, type Rect } from "@/lib/imageEdit";
import type { QualityIssue } from "@/lib/quality";
import { t } from "@/lib/i18n";

const s = (k: string) => t(`stitch.reviewNutritionLabel.${k}`);
/** G6: only these are shown; the others are recorded with the photo but never claimed on screen. */
export const SHOWN_ISSUES: QualityIssue[] = ["blur", "dark"];
export const shownIssues = (w: readonly string[]) => SHOWN_ISSUES.filter((i) => w.includes(i));

export type LabelPhase = { k: "label" } | { k: "extracting" } | { k: "retake"; hint: string | null } | { k: "failed"; message: string };

const TOOL =
  "flex flex-col items-center justify-center gap-gutter-xs py-gutter-sm px-gutter-xs rounded-lg border text-on-surface hover:bg-primary-container hover:border-sage-green transition-colors duration-state-change disabled:opacity-60";

export function ReviewLabel({
  photo,
  phase,
  busy,
  editError,
  extractLabel,
  canExtract,
  onRotate,
  onCrop,
  onRecheck,
  onRetake,
  onExtract,
  onCancel,
  children,
}: {
  photo: SlotView;
  phase: LabelPhase;
  busy: boolean;
  editError: string | null;
  extractLabel: string;
  canExtract: boolean;
  onRotate: () => void;
  onCrop: (r: Rect) => void;
  onRecheck: () => void;
  onRetake: () => void;
  onExtract: () => void;
  onCancel: () => void;
  /** The human check (Turnstile) and any sample-mode note. */
  children?: ReactNode;
}) {
  const [cropping, setCropping] = useState(false);
  const [zoom, setZoom] = useState(1);
  const [cropError, setCropError] = useState(false);
  const img = useRef<HTMLImageElement>(null);
  const issues = shownIssues(photo.warnings);
  const extracting = phase.k === "extracting";
  const locked = busy || extracting;

  function applyCrop() {
    const el = img.current;
    if (!el) return;
    const w = el.clientWidth;
    const h = el.clientHeight;
    const r = coverCrop({ w, h }, { w: photo.width, h: photo.height }, { x: 12, y: 12, w: w - 24, h: h - 24 }, zoom);
    if (!r) return setCropError(true);
    setCropError(false);
    setCropping(false);
    setZoom(1);
    onCrop(r);
  }

  return (
    <>
      <section aria-labelledby="preview-heading" className={SK.section}>
        <div className={SK.head}>
          <h2 id="preview-heading" className={SK.h2}>
            {s("previewTitle")}
          </h2>
          <span className="inline-flex items-center gap-gutter-xs px-gutter-sm py-gutter-xs rounded-full bg-primary-container text-on-primary-container font-label text-label-sm">
            <Sym name="photo_camera" className="text-[14px]" />
            <span>{s("stateCaptured")}</span>
          </span>
        </div>

        <article className="bg-surface-container-lowest border border-outline-variant rounded-xl p-gutter-md shadow-sm flex flex-col gap-gutter-md">
          <div className="relative rounded-lg bg-surface-container-low border border-outline-variant overflow-hidden min-h-[360px] flex items-center justify-center">
            {/* eslint-disable-next-line @next/next/no-img-element -- a local object URL of the user's own photo */}
            <img
              ref={img}
              src={photo.url}
              alt={t("stitchx.photoAlt")}
              className="w-full h-[380px] object-cover transition-transform duration-surface-enter"
              style={{ transform: `scale(${zoom})` }}
            />
            {cropping ? (
              <div className="absolute inset-3 border-2 border-primary bg-primary-container/15 rounded-md flex flex-col justify-between p-gutter-sm">
                <div className="flex items-center justify-between">
                  <span className="px-gutter-sm py-gutter-xs rounded-full bg-primary text-on-primary font-label text-label-sm">{s("cropModeBadge")}</span>
                  <button type="button" onClick={applyCrop} className="px-gutter-md py-gutter-xs rounded-full bg-surface-container-lowest border border-primary text-primary font-label text-label-sm shadow-sm">
                    {s("applyCropBtn")}
                  </button>
                </div>
                <p className="self-center px-gutter-md py-gutter-xs rounded-full bg-surface-container-lowest border border-outline-variant font-body text-body-sm text-on-surface shadow-sm text-center">{s("cropHint")}</p>
              </div>
            ) : (
              <div className="pointer-events-none absolute inset-5 border-2 border-dashed border-primary rounded-md flex flex-col justify-between" aria-hidden="true">
                <div className="flex items-start justify-between">
                  <span className="w-4 h-4 border-t-2 border-l-2 border-primary -mt-0.5 -ml-0.5 rounded-tl-sm" />
                  <span className="px-gutter-sm py-gutter-xs bg-surface-container-lowest border border-primary rounded-full font-label text-label-sm text-on-surface shadow-sm -mt-3">{t("stitchx.labelArea")}</span>
                  <span className="w-4 h-4 border-t-2 border-r-2 border-primary -mt-0.5 -mr-0.5 rounded-tr-sm" />
                </div>
                <div className="flex items-end justify-between">
                  <span className="w-4 h-4 border-b-2 border-l-2 border-primary -mb-0.5 -ml-0.5 rounded-bl-sm" />
                  <span className="w-4 h-4 border-b-2 border-r-2 border-primary -mb-0.5 -mr-0.5 rounded-br-sm" />
                </div>
              </div>
            )}
          </div>

          <div className="grid grid-cols-4 gap-gutter-sm" role="toolbar" aria-label={s("previewTitle")}>
            <button type="button" aria-pressed={cropping} disabled={locked} onClick={() => setCropping((c) => !c)} className={`${TOOL} ${cropping ? "bg-primary-container border-sage-green" : "bg-surface-container-low border-outline-variant"}`}>
              <Sym name="crop" className="text-[20px]" />
              <span className="font-label text-label-sm">{s("toolCrop")}</span>
            </button>
            <button type="button" disabled={locked} onClick={onRotate} className={`${TOOL} bg-surface-container-low border-outline-variant`}>
              <Sym name="rotate_right" className="text-[20px]" />
              <span className="font-label text-label-sm">{s("toolRotate")}</span>
            </button>
            <button type="button" aria-pressed={zoom > 1} disabled={locked} onClick={() => setZoom(nextZoom(zoom))} className={`${TOOL} ${zoom > 1 ? "bg-primary-container border-sage-green" : "bg-surface-container-low border-outline-variant"}`}>
              <Sym name={zoom > 1 ? "zoom_out" : "zoom_in"} className="text-[20px]" />
              <span className="font-label text-label-sm">{zoom > 1 ? `${s("toolZoom")} ${zoom}×` : s("toolZoom")}</span>
            </button>
            <button type="button" disabled={extracting} onClick={onRetake} className={`${TOOL} bg-surface-container-low border-outline-variant`}>
              <Sym name="photo_camera" className="text-[20px]" />
              <span className="font-label text-label-sm">{s("toolRetake")}</span>
            </button>
          </div>
          {(cropError || editError) && (
            <p role="alert" className="font-body text-body-sm text-error">
              {cropError ? t("stitchx.cropFailed") : editError}
            </p>
          )}
        </article>
      </section>

      <section aria-labelledby="quality-heading" className={SK.section}>
        <div className={SK.head}>
          <h2 id="quality-heading" className="font-headline text-title-md text-on-surface">
            {s("qualityHeading")}
          </h2>
          <button type="button" disabled={locked} onClick={onRecheck} className="font-label text-label-sm text-primary hover:underline disabled:opacity-60">
            {s("recheckBtn")}
          </button>
        </div>
        {busy ? (
          <div role="status" className="rounded-xl bg-surface-container-low border border-outline-variant p-gutter-lg font-body text-body-sm text-on-surface-variant">
            {t("stitchx.qualChecking")}
          </div>
        ) : issues.length === 0 ? (
          <div role="status" className="rounded-xl bg-success-container border border-sage-green p-gutter-lg flex items-start gap-gutter-md">
            <Sym name="check_circle" className="text-on-success-container text-[22px] shrink-0 mt-0.5" />
            <div className="flex-1 min-w-0 flex flex-col gap-gutter-xs">
              <p className="font-headline text-title-md text-on-success-container">{s("qualClearTitle")}</p>
              <p className="font-body text-body-sm text-on-success-container text-pretty">{s("qualClearBody")}</p>
            </div>
          </div>
        ) : (
          <div role="status" className="rounded-xl bg-warning-container border border-outline-variant p-gutter-lg flex items-start gap-gutter-md">
            <Sym name="warning" className="text-on-warning-container text-[22px] shrink-0 mt-0.5" />
            <div className="flex-1 min-w-0 flex flex-col gap-gutter-sm">
              {issues.map((i) => (
                <div key={i} className="flex flex-col gap-gutter-xs">
                  <p className="font-headline text-title-md text-on-warning-container">{t(i === "blur" ? "stitchx.qualBlurTitle" : "stitchx.qualDarkTitle")}</p>
                  <p className="font-body text-body-sm text-on-warning-container text-pretty">{t(i === "blur" ? "stitchx.qualBlurBody" : "stitchx.qualDarkBody")}</p>
                </div>
              ))}
            </div>
          </div>
        )}
      </section>

      {phase.k === "extracting" && (
        <Banner tone="primary" icon="auto_awesome" title={t("stitchx.extractingTitle")} actions={<button type="button" onClick={onCancel} className={SK.pillOutline}>{t("scan.cancel")}</button>}>
          <p aria-live="polite">{t("stitchx.extractingBody")}</p>
        </Banner>
      )}
      {phase.k === "failed" && (
        <Banner
          tone="error"
          icon="error"
          title={t("stitchx.extractFailedTitle")}
          actions={
            <>
              <button type="button" onClick={onExtract} disabled={!canExtract} className={SK.pillPrimary}>
                {s("retryBtn")}
              </button>
              <button type="button" onClick={onRetake} className={SK.pillOutline}>
                {s("retakeBtn")}
              </button>
            </>
          }
        >
          <p>{phase.message}</p>
        </Banner>
      )}
      {phase.k === "retake" && (
        <Banner tone="warning" icon="photo_camera" title={t("stitchx.retakeNeededTitle")} actions={<button type="button" onClick={onRetake} className={SK.pillPrimary}>{s("retakeBtn")}</button>}>
          <p>{t("scan.retakeMessage")}</p>
          {phase.hint && <p className="font-label">{phase.hint}</p>}
        </Banner>
      )}

      {children}

      <InfoNote label={s("reviewNoteText")}>
        <p>{s("reviewNoteText")}</p>
      </InfoNote>

      <div className={SK.actions}>
        <button type="button" disabled={!canExtract || locked} onClick={onExtract} className={SK.primary}>
          <Sym name="auto_awesome" className="text-[20px]" />
          <span>{extractLabel}</span>
        </button>
        <button type="button" disabled={extracting} onClick={onRetake} className={SK.secondary}>
          <span>{s("retakeBtn")}</span>
        </button>
      </div>
    </>
  );
}
