"use client";
// Camera frame → barcode digits, and the camera itself. Native BarcodeDetector where the browser has it (Android
// Chrome); otherwise the zxing-wasm reader (iOS Safari, desktop Chrome on Windows/Linux, older phones). The wasm file
// is self-hosted under /vendor so a stage or offline demo never depends on a CDN.
//
// Three different things are kept apart on purpose:
//   • an EMPTY frame (nothing in view)      → normal; never counts towards a fallback
//   • a reader EXCEPTION (detect()/decode throws) → counted; 3 in a row switch native → zxing, or fail
//   • an INITIALISATION failure (no API, no formats, wasm will not load) → decided before the first frame
// Camera failures are classified by what the error actually proves (see classifyCameraError).
import { checkBarcode, cleanCode } from "@/products/barcode";

// ───────────────────────────── readers ─────────────────────────────

export interface Hit {
  text: string;
  /** The detector's own label ("ean_13", "EAN-13"…). */
  format: string;
}
export type ReadOutcome =
  | { k: "frame"; hits: Hit[] } // hits may be empty: an ordinary unsuccessful frame
  | { k: "error"; error: unknown } // the reader threw
  | { k: "skip" }; // the video has no frame yet; the camera watchdog handles a stall

export type ReaderKind = "native" | "zxing";
export interface FrameReader {
  kind: ReaderKind;
  read(video: HTMLVideoElement): Promise<ReadOutcome>;
}
export type InitFailure = "no_api" | "no_formats" | "init_error";
export type InitResult = { ok: true; reader: FrameReader } | { ok: false; reason: InitFailure };

const ZXING_WASM = "/vendor/zxing_reader-3.1.8.wasm";
const NATIVE_FORMATS = ["ean_13", "ean_8", "upc_a", "upc_e"];
const MAX_W = 960;
/** Consecutive reader exceptions that count as a genuinely failing reader. */
export const MAX_READER_ERRORS = 3;

type NativeDetected = { rawValue: string; format?: string };
type NativeCtor = new (o: { formats: string[] }) => { detect(s: CanvasImageSource): Promise<NativeDetected[]> };
type NativeStatic = NativeCtor & { getSupportedFormats?: () => Promise<string[]> };

async function initNative(): Promise<InitResult> {
  const D = (globalThis as unknown as { BarcodeDetector?: NativeStatic }).BarcodeDetector;
  if (!D) return { ok: false, reason: "no_api" };
  try {
    const supported = (await D.getSupportedFormats?.()) ?? NATIVE_FORMATS;
    const formats = NATIVE_FORMATS.filter((f) => supported.includes(f));
    if (!formats.length) return { ok: false, reason: "no_formats" }; // e.g. a detector that only reads QR codes
    const det = new D({ formats });
    return {
      ok: true,
      reader: {
        kind: "native",
        async read(video) {
          try {
            const found = await det.detect(video);
            return { k: "frame", hits: found.map((b) => ({ text: b.rawValue, format: b.format ?? "unknown" })) };
          } catch (error) {
            return { k: "error", error };
          }
        },
      },
    };
  } catch {
    return { ok: false, reason: "init_error" };
  }
}

async function initZxing(): Promise<InitResult> {
  try {
    const z = await import("zxing-wasm/reader");
    // Awaited: a missing/blocked wasm fails HERE, not silently in every frame.
    await z.prepareZXingModule({
      overrides: { locateFile: (path: string, prefix: string) => (path.endsWith(".wasm") ? ZXING_WASM : prefix + path) },
      fireImmediately: true,
    });
    const canvas = document.createElement("canvas");
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    if (!ctx) return { ok: false, reason: "init_error" };
    return {
      ok: true,
      reader: {
        kind: "zxing",
        async read(video) {
          const w = video.videoWidth;
          const h = video.videoHeight;
          if (!w || !h) return { k: "skip" };
          try {
            const scale = Math.min(1, MAX_W / w);
            canvas.width = Math.round(w * scale);
            canvas.height = Math.round(h * scale);
            ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
            const out = await z.readBarcodes(ctx.getImageData(0, 0, canvas.width, canvas.height), {
              formats: ["EAN13", "EAN8", "UPCA", "UPCE"],
              tryHarder: true,
              maxNumberOfSymbols: 1,
            });
            return { k: "frame", hits: out.filter((r) => r.isValid).map((r) => ({ text: r.text, format: String(r.format) })) };
          } catch (error) {
            return { k: "error", error };
          }
        },
      },
    };
  } catch {
    return { ok: false, reason: "init_error" }; // the wasm could not load (offline, blocked)
  }
}

export function initReader(kind: ReaderKind): Promise<InitResult> {
  return kind === "native" ? initNative() : initZxing();
}

/** Native if it initialises, else zxing, else a named failure. `init` is injectable for tests. */
export async function initBestReader(init: (k: ReaderKind) => Promise<InitResult> = initReader): Promise<InitResult> {
  const native = await init("native");
  return native.ok ? native : init("zxing");
}

export interface ReaderState {
  kind: ReaderKind;
  /** Consecutive reader exceptions. */
  errors: number;
}
export type ReaderAction = "continue" | "switch_to_zxing" | "reader_failed";

/** Pure fallback policy. Empty frames and skipped frames never move the state towards a fallback. */
export function nextReaderState(state: ReaderState, outcome: ReadOutcome): { state: ReaderState; action: ReaderAction } {
  if (outcome.k === "skip") return { state, action: "continue" };
  if (outcome.k === "frame") return { state: { ...state, errors: 0 }, action: "continue" };
  const errors = state.errors + 1;
  if (errors < MAX_READER_ERRORS) return { state: { ...state, errors }, action: "continue" };
  return state.kind === "native"
    ? { state: { kind: "zxing", errors: 0 }, action: "switch_to_zxing" }
    : { state: { ...state, errors }, action: "reader_failed" };
}

// ───────────────────── accepting a detection ─────────────────────

export const CONFIRM_WINDOW_MS = 1500;
export interface Pending {
  code: string;
  at: number;
}

/**
 * A code is accepted only when the same valid GTIN is seen twice within CONFIRM_WINDOW_MS (one blurry misread is
 * not enough). Pure: the caller keeps `pending` between frames.
 */
export function confirmDetection(pending: Pending | null, hits: Hit[], now: number): { accepted: Hit | null; pending: Pending | null } {
  let next = pending && now - pending.at <= CONFIRM_WINDOW_MS ? pending : null;
  for (const h of hits) {
    const code = cleanCode(h.text);
    if (checkBarcode(code).kind !== "gtin") continue;
    if (next && next.code === code) return { accepted: { text: code, format: h.format }, pending: null };
    next = { code, at: now };
  }
  return { accepted: null, pending: next };
}

/** Continuous scanning: how long a counted code must be out of view before it counts again. */
export const REPEAT_GAP_MS = 1500;
/**
 * Continuous scanning: hits of the code just counted are dropped while it stays in view, so one packet held still is
 * one item. Pure: the caller keeps `last` (code, last time seen).
 */
export function dropRepeat(last: Pending | null, hits: Hit[], now: number): { hits: Hit[]; last: Pending | null } {
  if (!last || now - last.at > REPEAT_GAP_MS) return { hits, last: null };
  const rest = hits.filter((h) => cleanCode(h.text) !== last.code);
  return { hits: rest, last: rest.length < hits.length ? { ...last, at: now } : last };
}

// ───────────────────────────── camera ─────────────────────────────

export type CameraFailure =
  | "insecure"
  | "no_media_api"
  | "denied"
  | "not_allowed"
  | "blocked_by_policy"
  | "cannot_start"
  | "no_camera"
  | "no_rear_camera"
  | "rear_unconfirmed"
  | "camera_error";
export type PermissionState = "denied" | "prompt" | "granted" | "unknown";
export type Facing = "environment" | "user" | "unknown";
export type OpenResult = { ok: true; stream: MediaStream; facing: Facing } | { ok: false; failure: CameraFailure };

export interface CameraEnv {
  isSecureContext: boolean;
  mediaDevices?: Pick<MediaDevices, "getUserMedia"> | null;
  permissions?: { query(d: { name: PermissionName }): Promise<{ state: string }> } | null;
}
const liveEnv = (): CameraEnv => ({
  isSecureContext: typeof window !== "undefined" && window.isSecureContext,
  mediaDevices: typeof navigator !== "undefined" ? navigator.mediaDevices : null,
  permissions: typeof navigator !== "undefined" ? (navigator.permissions as CameraEnv["permissions"]) : null,
});

/** The site's camera permission as the browser reports it. Support varies, so any failure is "unknown". */
export async function cameraPermission(env: CameraEnv = liveEnv()): Promise<PermissionState> {
  try {
    const s = (await env.permissions?.query({ name: "camera" as PermissionName }))?.state;
    return s === "denied" || s === "prompt" || s === "granted" ? s : "unknown";
  } catch {
    return "unknown";
  }
}

/**
 * Names what a getUserMedia error proves, no more. NotAllowedError is "denied" only when the Permissions API says the
 * site is blocked; otherwise the prompt may merely have been dismissed or the OS/browser/policy may be blocking.
 */
export function classifyCameraError(e: unknown, perm: PermissionState, rear: boolean): CameraFailure {
  switch ((e as DOMException | undefined)?.name) {
    case "NotAllowedError":
      return perm === "denied" ? "denied" : "not_allowed";
    case "SecurityError":
      return "blocked_by_policy";
    case "NotReadableError":
    case "AbortError":
      return "cannot_start";
    case "OverconstrainedError":
      return "no_rear_camera";
    case "NotFoundError":
      return rear ? "no_rear_camera" : "no_camera";
    default:
      return "camera_error";
  }
}

const stopAll = (s: MediaStream) => s.getTracks().forEach((t) => t.stop());

/**
 * Opens a camera. Order: insecure context → no mediaDevices (neither makes a request) → `exact` rear camera → verify
 * what opened. Never retries with another camera by itself: `rear: false` is only used when the user chose it.
 */
export async function openCamera(opts: { rear: boolean }, env: CameraEnv = liveEnv()): Promise<OpenResult> {
  if (!env.isSecureContext) return { ok: false, failure: "insecure" };
  if (!env.mediaDevices?.getUserMedia) return { ok: false, failure: "no_media_api" };
  let stream: MediaStream;
  try {
    stream = await env.mediaDevices.getUserMedia({
      video: opts.rear ? { facingMode: { exact: "environment" }, width: { ideal: 1280 } } : { width: { ideal: 1280 } },
      audio: false,
    });
  } catch (e) {
    return { ok: false, failure: classifyCameraError(e, await cameraPermission(env), opts.rear) };
  }
  const reported = stream.getVideoTracks()[0]?.getSettings?.().facingMode;
  if (opts.rear) {
    if (reported && reported !== "environment") {
      stopAll(stream); // not the back camera after all: release it, let the user choose
      return { ok: false, failure: "rear_unconfirmed" };
    }
    return { ok: true, stream, facing: "environment" }; // reported, or confirmed by the satisfied `exact` constraint
  }
  return { ok: true, stream, facing: reported === "environment" || reported === "user" ? reported : "unknown" };
}
