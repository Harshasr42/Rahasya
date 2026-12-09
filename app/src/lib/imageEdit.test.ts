import { describe, expect, it } from "vitest";
import { coverCrop, MIN_CROP, nextRotation, nextZoom, rotatedSize, ZOOM_STEPS } from "./imageEdit";

describe("rotate", () => {
  it("turns a quarter clockwise and wraps", () => {
    expect(nextRotation(0)).toBe(90);
    expect(nextRotation(90)).toBe(180);
    expect(nextRotation(180)).toBe(270);
    expect(nextRotation(270)).toBe(0);
  });
  it("swaps width and height on a quarter turn only", () => {
    expect(rotatedSize({ w: 1200, h: 800 }, 0)).toEqual({ w: 1200, h: 800 });
    expect(rotatedSize({ w: 1200, h: 800 }, 90)).toEqual({ w: 800, h: 1200 });
    expect(rotatedSize({ w: 1200, h: 800 }, 180)).toEqual({ w: 1200, h: 800 });
    expect(rotatedSize({ w: 1200, h: 800 }, 270)).toEqual({ w: 800, h: 1200 });
  });
});

describe("zoom", () => {
  it("steps 1 → 1.5 → 2 → 1", () => {
    expect(ZOOM_STEPS).toEqual([1, 1.5, 2]);
    expect(nextZoom(1)).toBe(1.5);
    expect(nextZoom(1.5)).toBe(2);
    expect(nextZoom(2)).toBe(1);
  });
  it("an unknown zoom starts again from the first step", () => {
    expect(nextZoom(3)).toBe(1);
  });
});

describe("coverCrop", () => {
  const view = { w: 400, h: 380 };
  it("full frame over an exactly fitting image is the whole image", () => {
    expect(coverCrop({ w: 400, h: 400 }, { w: 800, h: 800 }, { x: 0, y: 0, w: 400, h: 400 })).toEqual({ x: 0, y: 0, w: 800, h: 800 });
  });
  it("object-cover crops the overflowing axis symmetrically", () => {
    // 1600×800 into 400×380: scale = max(0.25, 0.475) = 0.475; drawn 760 wide, offset -180.
    const r = coverCrop(view, { w: 1600, h: 800 }, { x: 0, y: 0, w: 400, h: 380 })!;
    expect(r.y).toBe(0);
    expect(r.h).toBe(800);
    expect(r.x).toBe(Math.floor(180 / 0.475));
    expect(r.x + r.w).toBe(Math.ceil(580 / 0.475));
  });
  it("an inset frame maps to the matching inner rectangle", () => {
    const r = coverCrop({ w: 400, h: 400 }, { w: 800, h: 800 }, { x: 12, y: 12, w: 376, h: 376 })!;
    expect(r).toEqual({ x: 24, y: 24, w: 752, h: 752 });
  });
  it("zoom narrows the crop about the centre", () => {
    const r = coverCrop({ w: 400, h: 400 }, { w: 800, h: 800 }, { x: 0, y: 0, w: 400, h: 400 }, 2)!;
    expect(r).toEqual({ x: 200, y: 200, w: 400, h: 400 });
  });
  it("is clamped to the image", () => {
    const r = coverCrop({ w: 400, h: 400 }, { w: 800, h: 800 }, { x: -50, y: -50, w: 600, h: 600 })!;
    expect(r).toEqual({ x: 0, y: 0, w: 800, h: 800 });
  });
  it("refuses degenerate input and crops smaller than MIN_CROP", () => {
    expect(coverCrop({ w: 0, h: 400 }, { w: 800, h: 800 }, { x: 0, y: 0, w: 10, h: 10 })).toBeNull();
    expect(coverCrop(view, { w: 800, h: 800 }, { x: 0, y: 0, w: 0, h: 10 })).toBeNull();
    expect(coverCrop(view, { w: 800, h: 800 }, { x: 10, y: 10, w: 20, h: 20 })).toBeNull();
    expect(coverCrop({ w: 400, h: 400 }, { w: MIN_CROP, h: MIN_CROP }, { x: 0, y: 0, w: 400, h: 400 })).toEqual({ x: 0, y: 0, w: MIN_CROP, h: MIN_CROP });
  });
});
