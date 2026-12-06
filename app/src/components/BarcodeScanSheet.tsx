"use client";
// A small camera sheet that returns ONE retail barcode (EAN/UPC with a valid check digit) and closes. Same reader as the
// Barcode screen (native BarcodeDetector, else self-hosted zxing-wasm). The camera is always released on close.
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Button } from "./ui";
import { IconBarcode, IconClose } from "./icons";
import { t } from "@/lib/i18n";
import { CameraStatus } from "./CameraStatus";
import { isProblem, useBarcodeCamera } from "@/lib/useBarcodeCamera";

export function ScanBarcodeButton({
  onCode,
  label,
  className = "",
}: {
  onCode: (code: string) => void;
  label: string;
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className={`pressable inline-flex min-h-9 items-center gap-1 rounded-lg border border-line-strong px-2 text-[13px] font-bold ${className}`}
      >
        <IconBarcode size={16} /> {label}
      </button>
      {open &&
        createPortal(
          <ScanSheet
            onClose={() => setOpen(false)}
            onCode={(c) => {
              setOpen(false);
              onCode(c);
            }}
          />,
          document.body,
        )}
    </>
  );
}

function ScanSheet({ onCode, onClose }: { onCode: (code: string) => void; onClose: () => void }) {
  const cb = useRef(onCode);
  useEffect(() => {
    cb.current = onCode;
  }, [onCode]);
  const { state: camState, facing, hint, videoRef, start: startCamera, chooseAvailableCamera } = useBarcodeCamera({ onCode: (code) => cb.current(code) });
  // Opens the camera when the sheet opens; the shared hook releases it when the sheet closes (unmount).
  useEffect(() => {
    void startCamera(true);
  }, [startCamera]);

  return (
    <div role="dialog" aria-modal="true" aria-label={t("retail.scanSheet")} className="fixed inset-0 z-[100] grid place-items-center bg-black/60 p-4">
      <div className="w-full max-w-md rounded-2xl bg-surface p-4 shadow-[var(--shadow-soft)]">
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-semibold">{t("retail.scanSheet")}</h2>
          <button type="button" aria-label={t("retail.billCancel")} onClick={onClose} className="pressable grid size-10 place-items-center rounded-lg">
            <IconClose size={16} />
          </button>
        </div>
        <div className="relative mt-3 aspect-[4/3] overflow-hidden rounded-xl bg-ink">
          <video ref={videoRef} playsInline muted className="absolute inset-0 size-full object-cover" aria-label={t("barcode.cameraLabel")} />
          {camState === "starting" && <p className="absolute inset-0 grid place-items-center text-on-primary">{t("barcode.starting")}</p>}
          {camState === "on" && facing !== "environment" && (
            <p className="absolute inset-x-0 top-2 text-center text-[13px] font-bold text-white drop-shadow">{t(facing === "user" ? "barcode.facingUser" : "barcode.facingUnknown")}</p>
          )}
        </div>
        {isProblem(camState) ? (
          <div className="mt-2">
            <CameraStatus state={camState} onRetry={() => void startCamera(true)} onUseAvailable={() => void chooseAvailableCamera()} />
          </div>
        ) : (
          <p className="mt-2 text-[14px] text-ink-2">{camState === "on" && hint ? t("barcode.noCodeHint") : t("retail.scanSheetNote")}</p>
        )}
        <Button variant="ghost" className="mt-2 w-full" onClick={onClose}>
          {t("retail.billCancel")}
        </Button>
      </div>
    </div>
  );
}
