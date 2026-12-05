// Upload validation — doc 06 §2, T-18: magic bytes, ≤ 5 MB, decoded dimensions ≤ 8000 px.
// Image bytes are never stored or logged.

export const MAX_BYTES = 5 * 1024 * 1024;
export const MAX_DIM = 8000;

export type ImageType = "image/jpeg" | "image/png" | "image/webp";
export type UploadCheck =
  | { ok: true; type: ImageType; width: number; height: number }
  | { ok: false; status: 413 | 415 | 400; code: "too_large" | "bad_type" | "bad_dimensions" | "unreadable_header" };

export function sniffType(b: Uint8Array): ImageType | null {
  if (b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "image/jpeg";
  if (b.length >= 8 && [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a].every((v, i) => b[i] === v)) return "image/png";
  if (b.length >= 12 && ascii(b, 0, 4) === "RIFF" && ascii(b, 8, 4) === "WEBP") return "image/webp";
  return null;
}

function ascii(b: Uint8Array, at: number, len: number): string {
  return String.fromCharCode(...b.subarray(at, at + len));
}
const u16be = (b: Uint8Array, i: number) => (b[i] << 8) | b[i + 1];
const u16le = (b: Uint8Array, i: number) => b[i] | (b[i + 1] << 8);
const u24le = (b: Uint8Array, i: number) => b[i] | (b[i + 1] << 8) | (b[i + 2] << 16);
const u32be = (b: Uint8Array, i: number) => ((b[i] << 24) >>> 0) + ((b[i + 1] << 16) | (b[i + 2] << 8) | b[i + 3]);

/** Read width/height from the file header without decoding pixels. */
export function readDimensions(b: Uint8Array, type: ImageType): { width: number; height: number } | null {
  if (type === "image/png") return b.length >= 24 ? { width: u32be(b, 16), height: u32be(b, 20) } : null;
  if (type === "image/webp") {
    const chunk = ascii(b, 12, 4);
    if (chunk === "VP8X" && b.length >= 30) return { width: u24le(b, 24) + 1, height: u24le(b, 27) + 1 };
    if (chunk === "VP8 " && b.length >= 30) return { width: u16le(b, 26) & 0x3fff, height: u16le(b, 28) & 0x3fff };
    if (chunk === "VP8L" && b.length >= 25) {
      const bits = b[21] | (b[22] << 8) | (b[23] << 16) | (b[24] << 24);
      return { width: (bits & 0x3fff) + 1, height: ((bits >> 14) & 0x3fff) + 1 };
    }
    return null;
  }
  // JPEG: walk markers to the first SOFn.
  let i = 2;
  while (i + 9 < b.length) {
    if (b[i] !== 0xff) return null;
    const marker = b[i + 1];
    if (marker === 0xd8 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) {
      i += 2;
      continue;
    }
    const len = u16be(b, i + 2);
    const isSof = marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc;
    if (isSof) return { height: u16be(b, i + 5), width: u16be(b, i + 7) };
    i += 2 + len;
  }
  return null;
}

export function checkUpload(b: Uint8Array): UploadCheck {
  if (b.length > MAX_BYTES) return { ok: false, status: 413, code: "too_large" };
  const type = sniffType(b);
  if (!type) return { ok: false, status: 415, code: "bad_type" };
  const dims = readDimensions(b, type);
  if (!dims || dims.width < 1 || dims.height < 1) return { ok: false, status: 400, code: "unreadable_header" };
  if (dims.width > MAX_DIM || dims.height > MAX_DIM) return { ok: false, status: 400, code: "bad_dimensions" };
  return { ok: true, type, ...dims };
}
