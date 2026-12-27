"use client";
// The counter's camera: a strip above the bill that stays on between items. Same reader and messages as every other
// camera screen (useBarcodeCamera); it is released when closed or when the screen is left.
import { useEffect } from "react";
import { CameraStatus } from "@/components/CameraStatus";
import { IconClose } from "@/components/icons";
import { t } from "@/lib/i18n";
import { isProblem, useBarcodeCamera } from "@/lib/useBarcodeCamera";

export function CounterCamera({ onCode, onClose, paused }: { onCode: (code: string) => void; onClose: () => void; paused: boolean }) {
  const { state, hint, videoRef, start, chooseAvailableCamera } = useBarcodeCamera({ onCode, continuous: true, paused });
  useEffect(() => {
    void start(true);
  }, [start]);
  return (
    <div className="mt-2">
      <div className="relative h-36 overflow-hidden rounded-2xl bg-ink">
        <video ref={videoRef} playsInline muted className="absolute inset-0 size-full object-cover" aria-label={t("barcode.cameraLabel")} />
        {state === "starting" && <p className="absolute inset-0 grid place-items-center text-on-primary">{t("barcode.starting")}</p>}
        {state === "on" && <span aria-hidden="true" className="absolute inset-x-10 inset-y-7 rounded-xl border-2 border-white/80" />}
        <button type="button" aria-label={t("barcode.stopCamera")} onClick={onClose} className="pressable absolute right-2 top-2 grid size-11 place-items-center rounded-full bg-surface text-ink">
          <IconClose size={18} />
        </button>
      </div>
      {isProblem(state) && (
        <div className="mt-2 flex justify-center">
          <CameraStatus state={state} onRetry={() => void start(true)} onUseAvailable={() => void chooseAvailableCamera()} />
        </div>
      )}
      {state === "on" && hint && <p className="mt-1 text-[13px] text-ink-2">{t("barcode.noCodeHint")}</p>}
    </div>
  );
}
