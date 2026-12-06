// TC-SEC-08..10 (unit level) — doc 07 §5. The HTTP-level run needs the deployed route.
import { describe, expect, it } from "vitest";
import { checkUpload, MAX_BYTES } from "./upload";

function png(w: number, h: number, extra = 0): Uint8Array {
  const b = new Uint8Array(33 + extra);
  b.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52]);
  new DataView(b.buffer).setUint32(16, w);
  new DataView(b.buffer).setUint32(20, h);
  return b;
}
function jpeg(w: number, h: number): Uint8Array {
  // SOI, APP0 (len 16), SOF0 (len 17)
  const app0 = [0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 1, 1, 0, 0, 1, 0, 1, 0, 0];
  const sof = [0xff, 0xc0, 0x00, 0x11, 8, h >> 8, h & 255, w >> 8, w & 255, 3, 1, 0x22, 0, 2, 0x11, 1, 3, 0x11, 1];
  return new Uint8Array([0xff, 0xd8, ...app0, ...sof, 0xff, 0xd9]);
}

describe("upload validation", () => {
  it("accepts a valid PNG and JPEG and reads dimensions", () => {
    expect(checkUpload(png(1200, 1568))).toMatchObject({ ok: true, type: "image/png", width: 1200, height: 1568 });
    expect(checkUpload(jpeg(1568, 1176))).toMatchObject({ ok: true, type: "image/jpeg", width: 1568, height: 1176 });
  });
  it("TC-SEC-08 a .txt renamed .jpg is rejected by magic bytes (415)", () => {
    const txt = new TextEncoder().encode("hello, this is not an image");
    expect(checkUpload(txt)).toMatchObject({ ok: false, status: 415 });
  });
  it("TC-SEC-09 a file over 5 MB is rejected (413)", () => {
    expect(checkUpload(png(100, 100, MAX_BYTES))).toMatchObject({ ok: false, status: 413 });
  });
  it("TC-SEC-10 a 10000 × 10000 px header is rejected (400)", () => {
    expect(checkUpload(png(10000, 10000))).toMatchObject({ ok: false, code: "bad_dimensions" });
    expect(checkUpload(jpeg(10000, 10000))).toMatchObject({ ok: false, code: "bad_dimensions" });
  });
  it("a truncated header is rejected", () => {
    expect(checkUpload(new Uint8Array([0xff, 0xd8, 0xff]))).toMatchObject({ ok: false });
  });
});

import { HEADER_BYTES, inspectImageHeader, MAX_DECODE_PIXELS, readHeifDimensions } from "./upload";

// ---- synthetic ISO-BMFF (HEIC) headers ----
const u32 = (n: number) => [(n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255];
const tag = (s: string) => [...s].map((c) => c.charCodeAt(0));
const mk = (type: string, ...body: number[][]) => {
  const inner = body.flat();
  return [...u32(8 + inner.length), ...tag(type), ...inner];
};
const ispe = (w: number, h: number) => mk("ispe", [0, 0, 0, 0], u32(w), u32(h));
const heic = (...ispes: number[][]) => {
  const ftyp = mk("ftyp", tag("heic"), u32(0), tag("mif1"));
  const meta = mk("meta", [0, 0, 0, 0], mk("hdlr", [0, 0, 0, 0]), mk("iprp", mk("ipco", ...ispes)));
  return new Uint8Array([...ftyp, ...meta]);
};

describe("readHeifDimensions", () => {
  it("reads a minimal HEIF header", () => expect(readHeifDimensions(heic(ispe(4032, 3024)))).toEqual({ width: 4032, height: 3024 }));
  it("with several ispe boxes (grid tiles) the largest wins", () => {
    expect(readHeifDimensions(heic(ispe(512, 512), ispe(4032, 3024), ispe(160, 120)))).toEqual({ width: 4032, height: 3024 });
  });
  it("returns null for no ispe, truncation, an oversized box length and a zero-length box loop — never throws", () => {
    expect(readHeifDimensions(heic())).toBeNull();
    const ok = heic(ispe(4000, 3000));
    expect(readHeifDimensions(ok.subarray(0, ok.length - 6))).toBeNull();
    const bad = new Uint8Array(ok);
    bad[ok.length - 28 + 3] = 0xff; // corrupt a box size
    expect(() => readHeifDimensions(bad)).not.toThrow();
    expect(readHeifDimensions(new Uint8Array(64))).toBeNull(); // zeros: size 0 boxes
    expect(readHeifDimensions(new Uint8Array([0, 0, 0, 8, ...tag("meta")]))).toBeNull();
  });
});

describe("inspectImageHeader (decides before any decode)", () => {
  const jpeg = (w: number, h: number) => new Uint8Array([0xff, 0xd8, 0xff, 0xc0, 0, 11, 8, (h >> 8) & 255, h & 255, (w >> 8) & 255, w & 255, 3, 0, 0, 0, 0, 0, 0]);
  it("accepts a 12 MP phone photo", () => expect(inspectImageHeader(jpeg(4032, 3024))).toMatchObject({ ok: true, type: "image/jpeg", width: 4032, height: 3024 }));
  it("rejects a 48 MP photo and anything over 8000 px", () => {
    expect(inspectImageHeader(jpeg(8000, 6000))).toEqual({ ok: false, reason: "too_many_pixels" });
    expect(inspectImageHeader(jpeg(8001, 100))).toEqual({ ok: false, reason: "too_many_pixels" });
    expect(4032 * 3024).toBeLessThan(MAX_DECODE_PIXELS);
  });
  it("rejects unknown bytes, whatever the file claims to be", () => {
    expect(inspectImageHeader(new TextEncoder().encode("hello, I am not an image at all"))).toEqual({ ok: false, reason: "unsupported_type" });
  });
  it("HEIC with readable dimensions passes; without them it is unverifiable, never decoded blind", () => {
    expect(inspectImageHeader(heic(ispe(4032, 3024)))).toMatchObject({ ok: true, type: "image/heic" });
    expect(inspectImageHeader(heic())).toEqual({ ok: false, reason: "unverifiable_dimensions" });
    expect(inspectImageHeader(heic(ispe(8000, 6000)))).toEqual({ ok: false, reason: "too_many_pixels" });
  });
  it("a corrupt JPEG header is 'corrupt'", () => expect(inspectImageHeader(new Uint8Array([0xff, 0xd8, 0xff, 0x00, 0, 0, 0, 0, 0, 0, 0, 0]))).toEqual({ ok: false, reason: "corrupt" }));
  it("reads at most HEADER_BYTES", () => expect(HEADER_BYTES).toBe(262144));
});
