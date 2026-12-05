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
