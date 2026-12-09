"use client";
// Chosen/captured photo → checked from its header → resized ≤ 1568 px → JPEG re-encode (strips EXIF) → QUALITY_V1.
// Two different kinds of "no" are kept apart (doc 12 T-13, T-14):
//   • HARD rejection — the file itself is unusable (empty, too large, not an image, corrupt, size not verifiable, too
//     many pixels for a phone to decode safely). Decided from the header BEFORE any decode. Never enters a slot.
//   • WARNING — blur / dark / glare / resolution are untuned heuristics: they inform, the user decides.
import { assessGray, fitWithin, QUALITY_V1, toGray, type QualityIssue } from "./quality";
import { HEADER_BYTES, inspectImageHeader, MAX_BYTES, MAX_ORIGINAL_BYTES } from "./upload";

export type PrepareFailure = "empty" | "too_large" | "unsupported_type" | "corrupt" | "unverifiable_dimensions" | "too_many_pixels" | "encode_failed";
export interface PreparedImage {
  blob: Blob;
  width: number;
  height: number;
  /** Heuristic quality warnings: never a reason to refuse the photo. */
  warnings: QualityIssue[];
}
export type PrepareResult = ({ ok: true } & PreparedImage) | { ok: false; reason: PrepareFailure };

/** The browser pieces prepareImage needs, injectable so the logic is testable without a browser. */
export interface ImageDeps {
  createBitmap(file: Blob, opts?: { resizeWidth?: number }): Promise<{ width: number; height: number; close(): void }>;
  canvas(w: number, h: number): { width: number; height: number; draw(bmp: unknown, w: number, h: number): void; gray(): Uint8ClampedArray; toJpeg(q: number): Promise<Blob | null> };
}

/** Fallback decoder: an <img> element. Some Android WebViews fail createImageBitmap on full-size camera photos (memory or
 *  format) while the image element opens them; it also applies the photo's EXIF rotation. */
async function decodeWithImg(file: Blob): Promise<{ width: number; height: number; close(): void }> {
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.decoding = "async";
    img.src = url;
    await img.decode();
    if (!img.naturalWidth || !img.naturalHeight) throw new Error("img_empty");
    return Object.assign(img, { close: () => img.removeAttribute("src") });
  } finally {
    URL.revokeObjectURL(url); // the decoded pixels stay with the element
  }
}

const browserDeps: ImageDeps = {
  async createBitmap(file, opts) {
    try {
      return await createImageBitmap(file, { imageOrientation: "from-image", ...(opts?.resizeWidth ? { resizeWidth: opts.resizeWidth, resizeQuality: "high" as const } : {}) });
    } catch (e) {
      if (opts?.resizeWidth) throw e; // the caller then tries a full decode
      console.warn("[camera] createImageBitmap failed, trying <img>", e);
      return decodeWithImg(file);
    }
  },
  canvas(w, h) {
    const c = document.createElement("canvas");
    c.width = w;
    c.height = h;
    const ctx = c.getContext("2d", { willReadFrequently: true });
    if (!ctx) throw new Error("canvas_unavailable");
    return {
      get width() {
        return c.width;
      },
      set width(v: number) {
        c.width = v;
      },
      get height() {
        return c.height;
      },
      set height(v: number) {
        c.height = v;
      },
      draw: (bmp, dw, dh) => ctx.drawImage(bmp as CanvasImageSource, 0, 0, dw, dh),
      gray: () => toGray(ctx.getImageData(0, 0, c.width, c.height).data),
      toJpeg: (q) => new Promise((res) => c.toBlob((b) => res(b), "image/jpeg", q)),
    };
  },
};

/** Decodes go one at a time: a second selection waits, so at most one bitmap is ever alive. */
let queue: Promise<unknown> = Promise.resolve();
/** How far to look for the size marker when the usual header read did not find it. */
const LONG_HEADER_BYTES = 4 * 1024 * 1024;

export function prepareImage(file: File, deps: ImageDeps = browserDeps): Promise<PrepareResult> {
  const run = queue.then(() => prepare(file, deps));
  queue = run.catch(() => undefined);
  return run;
}

async function prepare(file: File, deps: ImageDeps): Promise<PrepareResult> {
  if (file.size === 0) return { ok: false, reason: "empty" };
  if (file.size > MAX_ORIGINAL_BYTES) return { ok: false, reason: "too_large" };

  let header;
  try {
    header = inspectImageHeader(new Uint8Array(await file.slice(0, HEADER_BYTES).arrayBuffer()));
    // Some phones write large photo metadata before the size marker: look further before calling the file damaged.
    if (!header.ok && header.reason === "corrupt" && file.size > HEADER_BYTES)
      header = inspectImageHeader(new Uint8Array(await file.slice(0, Math.min(file.size, LONG_HEADER_BYTES)).arrayBuffer()));
  } catch {
    return { ok: false, reason: "corrupt" };
  }
  if (!header.ok) return { ok: false, reason: header.reason }; // nothing has been decoded

  const target = fitWithin(header.width, header.height, QUALITY_V1.uploadLongEdge);
  let bmp: Awaited<ReturnType<ImageDeps["createBitmap"]>> | null = null;
  const canvases: { width: number; height: number }[] = [];
  try {
    // Decode straight at the upload size when the browser can (large photos): verified, else a full decode (already bounded).
    const much = header.width * header.height > 2 * target.w * target.h;
    if (much) {
      try {
        const small = await deps.createBitmap(file, { resizeWidth: target.w });
        const long = Math.max(small.width, small.height);
        const aspectOk = Math.abs(small.width / small.height - header.width / header.height) < 0.02 || Math.abs(small.width / small.height - header.height / header.width) < 0.02;
        if (aspectOk && long <= QUALITY_V1.uploadLongEdge + 2 && long >= QUALITY_V1.uploadLongEdge * 0.95) bmp = small;
        else small.close();
      } catch {
        bmp = null;
      }
    }
    if (!bmp) {
      try {
        bmp = await deps.createBitmap(file);
      } catch {
        // A HEIC this browser cannot open is a format problem, not a damaged file.
        return { ok: false, reason: header.type === "image/heic" ? "unsupported_type" : "corrupt" };
      }
    }
    const up = fitWithin(bmp.width, bmp.height, QUALITY_V1.uploadLongEdge);
    const out = deps.canvas(up.w, up.h);
    canvases.push(out);
    out.draw(bmp, up.w, up.h);
    const blob = await out.toJpeg(0.9);
    if (!blob) return { ok: false, reason: "encode_failed" };
    if (blob.size > MAX_BYTES) return { ok: false, reason: "too_large" };

    const an = fitWithin(bmp.width, bmp.height, QUALITY_V1.analysisLongEdge);
    const a = deps.canvas(an.w, an.h);
    canvases.push(a);
    a.draw(bmp, an.w, an.h);
    const warnings = assessGray(a.gray(), an.w, an.h, Math.min(up.w, up.h));
    return { ok: true, blob, width: up.w, height: up.h, warnings };
  } catch {
    return { ok: false, reason: "encode_failed" };
  } finally {
    bmp?.close();
    for (const c of canvases) c.width = c.height = 0; // release the pixel buffers now, not at garbage collection
  }
}
