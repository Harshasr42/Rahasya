"use client";
// A scannable QR for a URL, drawn locally (no network, nothing leaves the device). qrcode-generator → GIF data URL.
import qrcode from "qrcode-generator";
import { useMemo } from "react";

export function QrCode({ value, label, size = 192 }: { value: string; label: string; size?: number }) {
  const src = useMemo(() => {
    const q = qrcode(0, "M");
    q.addData(value);
    q.make();
    return q.createDataURL(6, 4);
  }, [value]);
  // eslint-disable-next-line @next/next/no-img-element -- a data URL; next/image adds nothing
  return <img src={src} alt={label} width={size} height={size} style={{ imageRendering: "pixelated" }} className="rounded-lg border border-line bg-white" />;
}
