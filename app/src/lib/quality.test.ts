// QUALITY_V1 unit checks on synthetic images. TC-IQ-01..05 proper need the team's holdout photos (blocker).
import { describe, expect, it } from "vitest";
import { assessGray, fitWithin, laplacianVariance, QUALITY_V1 } from "./quality";

const W = 64;
const H = 64;
const img = (f: (x: number, y: number) => number) => {
  const g = new Uint8ClampedArray(W * H);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) g[y * W + x] = f(x, y);
  return g;
};
const sharpText = img((x, y) => ((x >> 2) + (y >> 2)) % 2 ? 230 : 30); // high-contrast checkerboard
const flat = img(() => 160); // no detail → blurry
const dark = img((x, y) => (((x >> 2) + (y >> 2)) % 2 ? 50 : 5));
const glare = img((x, y) => (x < 20 ? 255 : ((x >> 2) + (y >> 2)) % 2 ? 230 : 30));

describe("QUALITY_V1 (synthetic)", () => {
  it("clear image passes", () => expect(assessGray(sharpText, W, H, 1176)).toEqual([]));
  it("featureless image is flagged blurry", () => {
    expect(laplacianVariance(flat, W, H)).toBe(0);
    expect(assessGray(flat, W, H, 1176)).toContain("blur");
  });
  it("dark image is flagged", () => expect(assessGray(dark, W, H, 1176)).toContain("dark"));
  it("glare is flagged", () => expect(assessGray(glare, W, H, 1176)).toContain("glare"));
  it("low resolution is flagged", () => expect(assessGray(sharpText, W, H, 600)).toContain("resolution"));
  it("resize keeps the long edge ≤ 1568 px", () => {
    expect(fitWithin(4032, 3024, QUALITY_V1.uploadLongEdge)).toEqual({ w: 1568, h: 1176 });
    expect(fitWithin(800, 600, QUALITY_V1.uploadLongEdge)).toEqual({ w: 800, h: 600 });
  });
});
