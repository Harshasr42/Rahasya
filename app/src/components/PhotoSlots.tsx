"use client";
// The three guided label photos (nutrition required; front and ingredients optional): preview, quality warnings with
// Retake / Use anyway, and a specific message when a file is refused. Nothing is uploaded from here.
import { Alert, Button } from "./ui";
import { IconCamera, IconCheck } from "./icons";
import { t } from "@/lib/i18n";
import type { PrepareFailure } from "@/lib/camera";
import { PHOTO_SLOTS, type PhotoSlot } from "@/lib/photoTypes";
import type { QualityIssue } from "@/lib/quality";

export interface SlotView {
  ref: string;
  url: string;
  width: number;
  height: number;
  warnings: QualityIssue[];
  /** The user looked at the warnings and chose to use the photo anyway. */
  accepted: boolean;
}

export function PhotoSlots({
  slots,
  errors,
  busy,
  onPick,
  onRemove,
  onAccept,
}: {
  slots: Partial<Record<PhotoSlot, SlotView>>;
  errors: Partial<Record<PhotoSlot, PrepareFailure>>;
  busy: PhotoSlot | null;
  onPick: (slot: PhotoSlot, how: "camera" | "gallery") => void;
  onRemove: (slot: PhotoSlot) => void;
  onAccept: (slot: PhotoSlot) => void;
}) {
  return (
    <ul className="space-y-3">
      {PHOTO_SLOTS.map((slot) => {
        const v = slots[slot];
        const err = errors[slot];
        const working = busy === slot;
        return (
          <li key={slot} className="rounded-2xl border border-line bg-surface p-3">
            <div className="flex items-baseline justify-between gap-2">
              <h3 className="text-[17px] font-semibold">{t(`scan.slot.${slot}`)}</h3>
              <span className="shrink-0 text-[13px] font-bold text-ink-3">{t(slot === "nutrition" ? "scan.required" : "scan.optional")}</span>
            </div>
            <p className="text-[14px] text-ink-2">{t(`scan.slotNote.${slot}`)}</p>

            {v && (
              <div className="mt-2 flex gap-3">
                {/* eslint-disable-next-line @next/next/no-img-element -- a local blob preview, not a remote image */}
                <img src={v.url} alt={t("scan.previewAlt", { slot: t(`scan.slot.${slot}`) })} className="h-28 w-24 shrink-0 rounded-lg border border-line object-cover" />
                <div className="min-w-0 flex-1">
                  {v.warnings.length === 0 || v.accepted ? (
                    <p className="flex items-center gap-1 font-bold">
                      <IconCheck size={16} className="shrink-0" /> {t(v.accepted ? "scan.usingAnyway" : "scan.photoReady")}
                    </p>
                  ) : (
                    <div role="alert">
                      <p className="font-bold">{t("scan.warnLead")}</p>
                      <ul className="list-disc pl-5 text-[15px]">
                        {v.warnings.map((w) => (
                          <li key={w}>{t(`scan.hint.${w}`)}</li>
                        ))}
                      </ul>
                      <p className="mt-1 text-[14px] text-ink-2">{t("scan.warnNote")}</p>
                    </div>
                  )}
                </div>
              </div>
            )}

            {err && (
              <div className="mt-2">
                <Alert>
                  <p>{t(`scan.reject.${err}`)}</p>
                </Alert>
              </div>
            )}

            <div className="mt-2 flex flex-wrap gap-2">
              {!v ? (
                <>
                  <Button disabled={working} onClick={() => onPick(slot, "camera")}>
                    <IconCamera size={18} /> {t(working ? "scan.checkingPhoto" : "scan.takePhoto")}
                  </Button>
                  <Button variant="secondary" disabled={working} onClick={() => onPick(slot, "gallery")}>
                    {t("scan.chooseGallery")}
                  </Button>
                </>
              ) : (
                <>
                  <Button variant={v.warnings.length && !v.accepted ? "primary" : "secondary"} disabled={working} onClick={() => onPick(slot, "camera")}>
                    <IconCamera size={18} /> {t(working ? "scan.checkingPhoto" : "scan.retakePhoto")}
                  </Button>
                  {v.warnings.length > 0 && !v.accepted && (
                    <Button variant="secondary" onClick={() => onAccept(slot)}>
                      {t("scan.useAnyway")}
                    </Button>
                  )}
                  <Button variant="secondary" disabled={working} onClick={() => onPick(slot, "gallery")}>
                    {t("scan.chooseAnother")}
                  </Button>
                  <Button variant="ghost" onClick={() => onRemove(slot)}>
                    {t("scan.removePhoto")}
                  </Button>
                </>
              )}
            </div>
          </li>
        );
      })}
    </ul>
  );
}
