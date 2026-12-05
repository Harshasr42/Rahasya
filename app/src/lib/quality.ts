// Client image-quality gate QUALITY_V1 — doc 03 §4 (T-14). Pure functions on grayscale pixels.
// Starting values from doc 03 §4; they must be tuned on the team's holdout photos (blocker until then).

export const QUALITY_V1 = {
  version: "QUALITY_V1",
  analysisLongEdge: 512,
  /** Variance of a 3×3 Laplacian below this → blurry. STARTING VALUE — tune on holdout photos. */
  blurVarianceMin: 60,
  /** Mean luminance (0–255) below this → too dark. */
  darkMeanMin: 60,
  /** Share of pixels ≥ 250 above this → glare. */
  glareShareMax: 0.08,
  /** Short edge (px) of the upload after resizing below this → move closer. */
  shortEdgeMin: 720,
  /** Upload long edge cap (doc 12 T-13). */
  uploadLongEdge: 1568,
} as const;

export type QualityIssue = "blur" | "dark" | "glare" | "resolution";

export function laplacianVariance(gray: Uint8ClampedArray | Uint8Array, w: number, h: number): number {
  let sum = 0;
  let sumSq = 0;
  let n = 0;
  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      const i = y * w + x;
      const lap = gray[i - w] + gray[i + w] + gray[i - 1] + gray[i + 1] - 4 * gray[i];
      sum += lap;
      sumSq += lap * lap;
      n++;
    }
  }
  if (!n) return 0;
  const mean = sum / n;
  return sumSq / n - mean * mean;
}

export function assessGray(gray: Uint8ClampedArray | Uint8Array, w: number, h: number, uploadShortEdge: number): QualityIssue[] {
  const issues: QualityIssue[] = [];
  let total = 0;
  let bright = 0;
  for (let i = 0; i < gray.length; i++) {
    total += gray[i];
    if (gray[i] >= 250) bright++;
  }
  const mean = total / gray.length;
  if (mean < QUALITY_V1.darkMeanMin) issues.push("dark");
  if (bright / gray.length > QUALITY_V1.glareShareMax) issues.push("glare");
  if (laplacianVariance(gray, w, h) < QUALITY_V1.blurVarianceMin) issues.push("blur");
  if (uploadShortEdge < QUALITY_V1.shortEdgeMin) issues.push("resolution");
  return issues;
}

/** RGBA → luma (BT.601). */
export function toGray(rgba: Uint8ClampedArray): Uint8ClampedArray {
  const g = new Uint8ClampedArray(rgba.length / 4);
  for (let i = 0, j = 0; i < rgba.length; i += 4, j++) g[j] = (rgba[i] * 299 + rgba[i + 1] * 587 + rgba[i + 2] * 114) / 1000;
  return g;
}

export function fitWithin(w: number, h: number, longEdge: number): { w: number; h: number } {
  const s = Math.min(1, longEdge / Math.max(w, h));
  return { w: Math.round(w * s), h: Math.round(h * s) };
}
