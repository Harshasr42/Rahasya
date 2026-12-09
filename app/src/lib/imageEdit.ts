// Review Nutrition Label (Stitch): crop, rotate and zoom of the captured label photo, before anything is sent.
// The geometry is pure (unit-tested); `bakeEdit` draws it with a canvas in the browser. Zoom is for inspection only:
// it changes what the crop frame covers, never the pixels themselves. Every bake is re-checked by prepareImage().

export type Rotation = 0 | 90 | 180 | 270;
export interface Size {
  w: number;
  h: number;
}
export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** Smallest crop kept, in image pixels: a frame smaller than this cannot hold a readable nutrition table. */
export const MIN_CROP = 64;
/** The Zoom tool steps through these and wraps back to 1. */
export const ZOOM_STEPS = [1, 1.5, 2] as const;

/** Rotate tool: a quarter turn clockwise. */
export const nextRotation = (r: Rotation): Rotation => ((r + 90) % 360) as Rotation;

export function nextZoom(z: number): number {
  const i = ZOOM_STEPS.findIndex((s) => s === z);
  return ZOOM_STEPS[(i + 1) % ZOOM_STEPS.length];
}

/** Width and height after a rotation (a quarter turn swaps them). */
export const rotatedSize = (s: Size, r: Rotation): Size => (r % 180 === 0 ? { w: s.w, h: s.h } : { w: s.h, h: s.w });

/**
 * The image-pixel rectangle that shows inside `frame` (view pixels) when the image fills `view` like CSS
 * `object-fit: cover` and is then scaled by `zoom` about the centre. Clamped to the image; null when nothing usable
 * (degenerate sizes, or a result smaller than MIN_CROP on either side).
 */
export function coverCrop(view: Size, img: Size, frame: Rect, zoom = 1): Rect | null {
  if (!(view.w > 0 && view.h > 0 && img.w > 0 && img.h > 0 && frame.w > 0 && frame.h > 0 && zoom > 0)) return null;
  const s = Math.max(view.w / img.w, view.h / img.h) * zoom;
  const ox = (view.w - img.w * s) / 2;
  const oy = (view.h - img.h * s) / 2;
  const clamp = (v: number, max: number) => Math.min(max, Math.max(0, v));
  const x0 = Math.floor(clamp((frame.x - ox) / s, img.w));
  const y0 = Math.floor(clamp((frame.y - oy) / s, img.h));
  const x1 = Math.ceil(clamp((frame.x + frame.w - ox) / s, img.w));
  const y1 = Math.ceil(clamp((frame.y + frame.h - oy) / s, img.h));
  if (x1 - x0 < MIN_CROP || y1 - y0 < MIN_CROP) return null;
  return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 };
}

/** Draw `source` turned by `rotation`, then cut to `crop` (in the rotated image's pixels), as a JPEG. Browser only. */
export async function bakeEdit(source: Blob, rotation: Rotation, crop: Rect | null): Promise<Blob> {
  const bmp = await createImageBitmap(source);
  try {
    const out = rotatedSize({ w: bmp.width, h: bmp.height }, rotation);
    const turned = document.createElement("canvas");
    turned.width = out.w;
    turned.height = out.h;
    const ctx = turned.getContext("2d");
    if (!ctx) throw new Error("encode_failed");
    ctx.translate(out.w / 2, out.h / 2);
    ctx.rotate((rotation * Math.PI) / 180);
    ctx.drawImage(bmp, -bmp.width / 2, -bmp.height / 2);
    const r = crop ?? { x: 0, y: 0, w: out.w, h: out.h };
    const cut = document.createElement("canvas");
    cut.width = r.w;
    cut.height = r.h;
    const c2 = cut.getContext("2d");
    if (!c2) throw new Error("encode_failed");
    c2.drawImage(turned, r.x, r.y, r.w, r.h, 0, 0, r.w, r.h);
    return await new Promise<Blob>((res, rej) => cut.toBlob((b) => (b ? res(b) : rej(new Error("encode_failed"))), "image/jpeg", 0.92));
  } finally {
    bmp.close();
  }
}
