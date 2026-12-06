"use client";
// A small camera sheet that returns ONE retail barcode (EAN/UPC with a valid check digit) and closes. Same reader as the
// Barcode screen (native BarcodeDetector, else self-hosted zxing-wasm). The camera is always released on close.
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Button } from "./ui";
import { IconBarcode, IconClose } from "./icons";
import { t } from "@/lib/i18n";
import { cameraAvailable, createFrameReader } from "@/lib/barcodeReader";
import { checkBarcode, cleanCode } from "@/products/barcode";

type Cam = "starting" | "on" | "unsupported" | "denied" | "insecure";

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

function ScanSheet({
  onCode,
  onClose,
}: {
  onCode: (code: string) => void;
  onClose: () => void;
}) {
  const [cam, setCam] = useState<Cam>("starting");
  const video = useRef<HTMLVideoElement>(null);
  // The parent re-renders while the camera runs; keep the latest callback without restarting the camera.
  const cb = useRef(onCode);
  useEffect(() => {
    cb.current = onCode;
  }, [onCode]);

  useEffect(() => {
    let stream: MediaStream | null = null;
    let timer: number | null = null;
    let alive = true;
    (async () => {
      if (!window.isSecureContext) return setCam("insecure");
      if (!cameraAvailable()) return setCam("unsupported");
      const reader = await createFrameReader();
      if (!alive) return;
      if (!reader) return setCam("unsupported");
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: "environment", width: { ideal: 1280 } },
          audio: false,
        });
      } catch (e) {
        if (alive)
          setCam(
            (e as DOMException)?.name === "NotAllowedError"
              ? "denied"
              : "unsupported",
          );
        return;
      }
      if (!alive || !video.current)
        return stream.getTracks().forEach((tr) => tr.stop());
      video.current.srcObject = stream;
      await video.current.play().catch(() => undefined);
      setCam("on");
      const tick = async () => {
        if (!alive || !video.current) return;
        if (video.current.readyState >= 2) {
          const code = (await reader.read(video.current))
            .map(cleanCode)
            .find((c) => checkBarcode(c).kind === "gtin");
          if (code && alive) return cb.current(code);
        }
        if (alive)
          timer = window.setTimeout(tick, reader.kind === "native" ? 250 : 400);
      };
      void tick();
    })();
    return () => {
      alive = false;
      if (timer) window.clearTimeout(timer);
      stream?.getTracks().forEach((tr) => tr.stop());
    };
  }, []);

  const msg =
    cam === "unsupported"
      ? "barcode.noDetector"
      : cam === "denied"
        ? "barcode.cameraDenied"
        : cam === "insecure"
          ? "barcode.insecure"
          : null;
  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={t("retail.scanSheet")}
      className="fixed inset-0 z-[100] grid place-items-center bg-black/60 p-4"
    >
      <div className="w-full max-w-md rounded-2xl bg-surface p-4 shadow-[var(--shadow-soft)]">
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-semibold">{t("retail.scanSheet")}</h2>
          <button
            type="button"
            aria-label={t("retail.billCancel")}
            onClick={onClose}
            className="pressable grid size-10 place-items-center rounded-lg"
          >
            <IconClose size={16} />
          </button>
        </div>
        <div className="relative mt-3 aspect-[4/3] overflow-hidden rounded-xl bg-ink">
          <video
            ref={video}
            playsInline
            muted
            className="absolute inset-0 size-full object-cover"
            aria-label={t("barcode.cameraLabel")}
          />
          {cam === "starting" && (
            <p className="absolute inset-0 grid place-items-center text-on-primary">
              {t("barcode.starting")}
            </p>
          )}
        </div>
        {msg ? (
          <p role="alert" className="mt-2 font-bold text-danger">
            {t(msg)}
          </p>
        ) : (
          <p className="mt-2 text-[14px] text-ink-2">
            {t("retail.scanSheetNote")}
          </p>
        )}
        <Button variant="ghost" className="mt-2 w-full" onClick={onClose}>
          {t("retail.billCancel")}
        </Button>
      </div>
    </div>
  );
}
