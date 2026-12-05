"use client";
// Camera → resize ≤ 1568 px → JPEG re-encode (strips EXIF) → QUALITY_V1 check (doc 12 T-13, T-14).
import { assessGray, fitWithin, QUALITY_V1, toGray, type QualityIssue } from "./quality";

export interface PreparedImage {
  blob: Blob;
  width: number;
  height: number;
  issues: QualityIssue[];
}

function canvas(w: number, h: number): { c: HTMLCanvasElement; ctx: CanvasRenderingContext2D } {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  const ctx = c.getContext("2d", { willReadFrequently: true });
  if (!ctx) throw new Error("canvas_unavailable");
  return { c, ctx };
}

export async function prepareImage(file: File): Promise<PreparedImage> {
  // EXIF orientation applied here; the re-encoded JPEG carries no EXIF metadata.
  const bmp = await createImageBitmap(file, { imageOrientation: "from-image" });
  const up = fitWithin(bmp.width, bmp.height, QUALITY_V1.uploadLongEdge);
  const { c, ctx } = canvas(up.w, up.h);
  ctx.drawImage(bmp, 0, 0, up.w, up.h);
  const blob = await new Promise<Blob>((res, rej) => c.toBlob((b) => (b ? res(b) : rej(new Error("encode_failed"))), "image/jpeg", 0.9));

  const an = fitWithin(bmp.width, bmp.height, QUALITY_V1.analysisLongEdge);
  const a = canvas(an.w, an.h);
  a.ctx.drawImage(bmp, 0, 0, an.w, an.h);
  const gray = toGray(a.ctx.getImageData(0, 0, an.w, an.h).data);
  bmp.close();
  return { blob, width: up.w, height: up.h, issues: assessGray(gray, an.w, an.h, Math.min(up.w, up.h)) };
}
