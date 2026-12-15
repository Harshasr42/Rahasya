import { describe, expect, it, vi } from "vitest";
import { type ImageDeps, prepareImage } from "./camera";

const jpegHeader = (w: number, h: number) => new Uint8Array([0xff, 0xd8, 0xff, 0xc0, 0, 11, 8, (h >> 8) & 255, h & 255, (w >> 8) & 255, w & 255, 3, 0, 0, 0, 0, 0, 0]);
const file = (bytes: Uint8Array | number, type = "image/jpeg") => new File([typeof bytes === "number" ? new Uint8Array(bytes) : (bytes as BlobPart)], "p", { type });

function fakes(over: { gray?: number; jpeg?: Blob | null; bitmap?: () => { width: number; height: number } } = {}) {
  const closed = vi.fn();
  const canvases: { width: number; height: number }[] = [];
  let alive = 0;
  let peak = 0;
  const createBitmap = vi.fn(async (_f: Blob, o?: { resizeWidth?: number }) => {
    alive++;
    peak = Math.max(peak, alive);
    await new Promise((r) => setTimeout(r, 5));
    const b = over.bitmap?.() ?? (o?.resizeWidth ? { width: o.resizeWidth, height: Math.round((o.resizeWidth * 3024) / 4032) } : { width: 4032, height: 3024 });
    return {
      ...b,
      close: () => {
        alive--;
        closed();
      },
    };
  });
  const deps: ImageDeps = {
    createBitmap,
    canvas: (w, h) => {
      const c = { width: w, height: h, draw() {}, gray: () => new Uint8ClampedArray(c.width * c.height).fill(over.gray ?? 128), toJpeg: async () => (over.jpeg === undefined ? new Blob([new Uint8Array(1000)]) : over.jpeg) };
      canvases.push(c);
      return c;
    },
  };
  return { deps, createBitmap, closed, canvases, peak: () => peak };
}

describe("hard rejections happen before any decode", () => {
  it.each([
    ["an empty file", () => file(0), "empty"],
    ["a file over 25 MB", () => file(26 * 1024 * 1024), "too_large"],
    ["text pretending to be an image", () => file(new TextEncoder().encode("hello, this is plainly not a photograph at all"), "image/jpeg"), "unsupported_type"],
    ["a file claiming image/heic with non-HEIF bytes", () => file(new TextEncoder().encode("not a heif file, just words here...."), "image/heic"), "unsupported_type"],
    ["a 48 MP photo (from its header)", () => file(jpegHeader(8000, 6000)), "too_many_pixels"],
    ["a corrupt JPEG header", () => file(new Uint8Array([0xff, 0xd8, 0xff, 0x00, 0, 0, 0, 0, 0, 0, 0, 0])), "corrupt"],
    ["a HEIC whose size cannot be read", () => file(new Uint8Array([0, 0, 0, 24, 0x66, 0x74, 0x79, 0x70, 0x68, 0x65, 0x69, 0x63, 0, 0, 0, 0, 0x6d, 0x69, 0x66, 0x31, 0, 0, 0, 0]), "image/heic"), "unverifiable_dimensions"],
  ])("%s → %s, createImageBitmap never called", async (_n, make, reason) => {
    const f = fakes();
    expect(await prepareImage(make(), f.deps)).toEqual({ ok: false, reason });
    expect(f.createBitmap).not.toHaveBeenCalled();
  });
});

describe("accepted photos and warnings", () => {
  it("a 12 MP photo is prepared at ≤ 1568 px, and releases the bitmap and canvases", async () => {
    const f = fakes();
    const r = await prepareImage(file(jpegHeader(4032, 3024)), f.deps);
    expect(r.ok && Math.max(r.width, r.height)).toBeLessThanOrEqual(1568);
    expect(f.closed).toHaveBeenCalledTimes(1);
    expect(f.canvases.every((c) => c.width === 0 && c.height === 0)).toBe(true);
  });
  it("quality problems are warnings, never a rejection (a flat grey photo is 'blur', still ok:true)", async () => {
    const r = await prepareImage(file(jpegHeader(4032, 3024)), fakes({ gray: 128 }).deps);
    expect(r.ok).toBe(true);
    expect(r.ok && r.warnings).toContain("blur");
  });
  it("a forced encode failure → encode_failed, and everything is still released", async () => {
    const f = fakes({ jpeg: null });
    expect(await prepareImage(file(jpegHeader(4032, 3024)), f.deps)).toEqual({ ok: false, reason: "encode_failed" });
    expect(f.closed).toHaveBeenCalledTimes(1);
    expect(f.canvases.every((c) => c.width === 0)).toBe(true);
  });
  it("a decode failure → corrupt", async () => {
    const f = fakes();
    f.createBitmap.mockRejectedValue(new Error("decode"));
    expect(await prepareImage(file(jpegHeader(1600, 1200)), f.deps)).toEqual({ ok: false, reason: "corrupt" });
  });
  it("a prepared JPEG over the server's 5 MB limit is refused", async () => {
    const big = new Blob([new Uint8Array(5 * 1024 * 1024 + 1)]);
    expect(await prepareImage(file(jpegHeader(1600, 1200)), fakes({ jpeg: big }).deps)).toEqual({ ok: false, reason: "too_large" });
  });
});

describe("resize-on-decode and serialisation", () => {
  it("a resized decode with the wrong shape is closed and replaced by a full decode", async () => {
    const f = fakes();
    let n = 0;
    f.createBitmap.mockImplementation(async (_f, o) => {
      n++;
      const close = f.closed;
      return o?.resizeWidth ? { width: 1568, height: 2091, close } : { width: 4032, height: 3024, close };
    });
    const r = await prepareImage(file(jpegHeader(4032, 3024)), f.deps);
    expect(r.ok && r.width).toBe(1568);
    expect(n).toBe(2);
    expect(f.closed).toHaveBeenCalledTimes(2); // the rejected small bitmap AND the final one
  });
  it("two photos chosen at once are decoded one at a time", async () => {
    const f = fakes();
    await Promise.all([prepareImage(file(jpegHeader(1600, 1200)), f.deps), prepareImage(file(jpegHeader(1600, 1200)), f.deps)]);
    expect(f.createBitmap).toHaveBeenCalledTimes(2);
    expect(f.peak()).toBe(1);
  });
});

describe("phones with large photo metadata", () => {
  it("finds the size marker past the first 256 KB instead of calling the photo damaged", async () => {
    // SOI, then five 64 KB APP1 metadata segments (320 KB), then the size marker.
    const seg = new Uint8Array(65535 + 2);
    seg.set([0xff, 0xe1, 0xff, 0xff]);
    const parts = [new Uint8Array([0xff, 0xd8]), seg, seg, seg, seg, seg, jpegHeader(4032, 3024).slice(2)];
    const bytes = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
    let at = 0;
    for (const p of parts) {
      bytes.set(p, at);
      at += p.length;
    }
    const f = fakes();
    const r = await prepareImage(file(bytes), f.deps);
    expect(r.ok).toBe(true);
  });
});
