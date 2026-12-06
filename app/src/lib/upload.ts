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

// ───────── Client-side pre-decode inspection (phones: a decoded bitmap costs width × height × 4 bytes of RAM) ─────────

/**
 * Most pixels we will ever decode on the device. 4096² = 16.7 MP (≈ 64 MB as RGBA): normal 12 MP phone photos pass,
 * 48–50 MP "high-res" captures do not. A conservative STARTING value: raise it only from recorded device tests.
 */
export const MAX_DECODE_PIXELS = 4096 * 4096;
/** Hard cap on the original file we will even read (anything larger is refused before a single byte is decoded). */
export const MAX_ORIGINAL_BYTES = 25 * 1024 * 1024;
/** How much of the file's start is read to learn its type and dimensions. */
export const HEADER_BYTES = 256 * 1024;

const HEIF_BRANDS = new Set(["heic", "heix", "hevc", "heim", "heis", "mif1", "msf1"]);
export const isHeif = (b: Uint8Array) => b.length >= 12 && ascii(b, 4, 4) === "ftyp" && HEIF_BRANDS.has(ascii(b, 8, 4));

/**
 * Width/height of a HEIC/HEIF from its `ispe` property boxes (meta → iprp → ipco → ispe), largest one wins (grid and
 * tiled images list the tiles too). Reads only the given bytes; any inconsistency returns null (never throws, never loops).
 */
export function readHeifDimensions(b: Uint8Array): { width: number; height: number } | null {
  let budget = 4000; // total boxes visited: bounds the walk whatever the file claims
  const box = (at: number, end: number): { type: string; start: number; end: number; body: number } | null => {
    if (at + 8 > end) return null;
    let size = u32be(b, at);
    let body = at + 8;
    if (size === 1) {
      if (at + 16 > end) return null;
      if (u32be(b, at + 8) !== 0) return null; // > 4 GiB boxes are not a phone photo
      size = u32be(b, at + 12);
      body = at + 16;
    } else if (size === 0) size = end - at;
    if (size < body - at || at + size > end) return null;
    return { type: ascii(b, at + 4, 4), start: at, end: at + size, body };
  };
  const children = (from: number, end: number, want: string): { start: number; end: number; body: number } | null => {
    for (let at = from; at < end && budget-- > 0; ) {
      const bx = box(at, end);
      if (!bx) return null;
      if (bx.type === want) return bx;
      at = bx.end;
    }
    return null;
  };
  const meta = children(0, b.length, "meta");
  if (!meta) return null;
  const iprp = children(meta.body + 4, meta.end, "iprp"); // `meta` is a FullBox: 4 bytes version/flags first
  const ipco = iprp && children(iprp.body, iprp.end, "ipco");
  if (!ipco) return null;
  let width = 0;
  let height = 0;
  for (let at = ipco.body; at < ipco.end && budget-- > 0; ) {
    const bx = box(at, ipco.end);
    if (!bx) return null;
    if (bx.type === "ispe" && bx.end - bx.body >= 12) {
      const w = u32be(b, bx.body + 4);
      const h = u32be(b, bx.body + 8);
      if (w * h > width * height) {
        width = w;
        height = h;
      }
    }
    at = bx.end;
  }
  return width > 0 && height > 0 ? { width, height } : null;
}

export type HeaderCheck =
  | { ok: true; type: ImageType | "image/heic"; width: number; height: number }
  | { ok: false; reason: "unsupported_type" | "corrupt" | "unverifiable_dimensions" | "too_many_pixels" };

/**
 * Decide from the file's first bytes ONLY (never from file.type) whether it may be decoded. HEIC cannot skip the size
 * check: no readable dimensions means rejection, not a blind decode.
 */
export function inspectImageHeader(b: Uint8Array): HeaderCheck {
  let type: ImageType | "image/heic" | null = sniffType(b);
  if (!type && isHeif(b)) type = "image/heic";
  if (!type) return { ok: false, reason: "unsupported_type" };
  const dims = type === "image/heic" ? readHeifDimensions(b) : readDimensions(b, type);
  if (!dims || dims.width < 1 || dims.height < 1) return { ok: false, reason: type === "image/heic" ? "unverifiable_dimensions" : "corrupt" };
  if (dims.width > MAX_DIM || dims.height > MAX_DIM || dims.width * dims.height > MAX_DECODE_PIXELS) return { ok: false, reason: "too_many_pixels" };
  return { ok: true, type, ...dims };
}
