"use client";
// Camera frame → barcode digits. Native BarcodeDetector where the browser has it (Android Chrome); otherwise the
// zxing-wasm reader (iOS Safari, desktop Chrome on Windows/Linux, older phones). The wasm file is self-hosted under
// /vendor so a stage or offline demo never depends on a CDN. Typing the barcode and photographing the label remain
// available on every screen whatever happens here.

export interface FrameReader {
  kind: "native" | "zxing";
  /** Digits of every retail barcode visible in the current frame (may be empty). Never throws. */
  read(video: HTMLVideoElement): Promise<string[]>;
}

const ZXING_WASM = "/vendor/zxing_reader-3.1.8.wasm";
const NATIVE_FORMATS = ["ean_13", "ean_8", "upc_a", "upc_e"];
const MAX_W = 960;

type NativeCtor = new (o: { formats: string[] }) => { detect(s: CanvasImageSource): Promise<{ rawValue: string }[]> };
type NativeStatic = NativeCtor & { getSupportedFormats?: () => Promise<string[]> };

async function nativeReader(): Promise<FrameReader | null> {
  const D = (globalThis as unknown as { BarcodeDetector?: NativeStatic }).BarcodeDetector;
  if (!D) return null;
  try {
    const supported = (await D.getSupportedFormats?.()) ?? NATIVE_FORMATS;
    const formats = NATIVE_FORMATS.filter((f) => supported.includes(f));
    if (!formats.length) return null; // e.g. a detector that only reads QR codes
    const det = new D({ formats });
    return {
      kind: "native",
      async read(video) {
        try {
          return (await det.detect(video)).map((b) => b.rawValue);
        } catch {
          return [];
        }
      },
    };
  } catch {
    return null;
  }
}

async function zxingReader(): Promise<FrameReader | null> {
  try {
    const z = await import("zxing-wasm/reader");
    z.prepareZXingModule({ overrides: { locateFile: (path: string, prefix: string) => (path.endsWith(".wasm") ? ZXING_WASM : prefix + path) } });
    const canvas = document.createElement("canvas");
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    if (!ctx) return null;
    return {
      kind: "zxing",
      async read(video) {
        const w = video.videoWidth;
        const h = video.videoHeight;
        if (!w || !h) return [];
        const scale = Math.min(1, MAX_W / w);
        canvas.width = Math.round(w * scale);
        canvas.height = Math.round(h * scale);
        ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
        try {
          const out = await z.readBarcodes(ctx.getImageData(0, 0, canvas.width, canvas.height), {
            formats: ["EAN13", "EAN8", "UPCA", "UPCE"],
            tryHarder: true,
            maxNumberOfSymbols: 1,
          });
          return out.filter((r) => r.isValid).map((r) => r.text);
        } catch {
          return [];
        }
      },
    };
  } catch {
    return null; // the wasm could not load (offline, blocked): the typed barcode still works
  }
}

/** The best reader this browser can run, or null (then the UI offers typing the barcode / a label photo). */
export async function createFrameReader(): Promise<FrameReader | null> {
  return (await nativeReader()) ?? (await zxingReader());
}

export function cameraAvailable(): boolean {
  return typeof navigator !== "undefined" && !!navigator.mediaDevices?.getUserMedia && typeof window !== "undefined" && window.isSecureContext;
}
