"use client";
// A scannable QR for a URL, drawn locally (no network, nothing leaves the device). qrcode-generator → GIF data URL.
import qrcode from "qrcode-generator";
import { useMemo } from "react";

export function QrCode({ value, label, size = 192, level = "M", className = "" }: { value: string; label: string; size?: number; /** "L" holds more in fewer squares: for a screen, which is never torn or stained. */ level?: "L" | "M"; className?: string }) {
  const src = useMemo(() => {
    const q = qrcode(0, level);
    q.addData(value);
    q.make();
    // The margin is in pixels: 4 squares of white, which scanners need to find the code.
    return q.createDataURL(6, 24);
  }, [value, level]);
  // eslint-disable-next-line @next/next/no-img-element -- a data URL; next/image adds nothing
  return <img src={src} alt={label} width={size} height={size} style={{ imageRendering: "pixelated" }} className={`rounded-lg border border-line bg-white ${className}`} />;
}
