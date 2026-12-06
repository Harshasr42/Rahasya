import { describe, expect, it, vi } from "vitest";
import {
  type CameraEnv,
  classifyCameraError,
  confirmDetection,
  initBestReader,
  type InitResult,
  nextReaderState,
  openCamera,
  type ReadOutcome,
  type ReaderState,
} from "./barcodeReader";

const EMPTY: ReadOutcome = { k: "frame", hits: [] };
const ERR: ReadOutcome = { k: "error", error: new Error("boom") };

function run(start: ReaderState, outcomes: ReadOutcome[]) {
  let state = start;
  const actions: string[] = [];
  for (const o of outcomes) {
    const r = nextReaderState(state, o);
    state = r.state;
    actions.push(r.action);
  }
  return { state, actions };
}

describe("reader fallback policy", () => {
  it("100 empty frames never leave native", () => {
    const { state, actions } = run({ kind: "native", errors: 0 }, Array(100).fill(EMPTY));
    expect(state.kind).toBe("native");
    expect(actions.every((a) => a === "continue")).toBe(true);
  });
  it("skipped frames (no video yet) are neither success nor failure", () => {
    const { state } = run({ kind: "native", errors: 2 }, [{ k: "skip" }, { k: "skip" }]);
    expect(state).toEqual({ kind: "native", errors: 2 });
  });
  it("3 consecutive exceptions switch native → zxing", () => {
    const { state, actions } = run({ kind: "native", errors: 0 }, [ERR, ERR, ERR]);
    expect(actions).toEqual(["continue", "continue", "switch_to_zxing"]);
    expect(state).toEqual({ kind: "zxing", errors: 0 });
  });
  it("error, empty frame, error, error → still native (a frame resets the count)", () => {
    const { state, actions } = run({ kind: "native", errors: 0 }, [ERR, EMPTY, ERR, ERR]);
    expect(state.kind).toBe("native");
    expect(actions).not.toContain("switch_to_zxing");
  });
  it("zxing failing 3 times in a row → reader_failed", () => {
    const { actions } = run({ kind: "zxing", errors: 0 }, [ERR, ERR, ERR]);
    expect(actions[2]).toBe("reader_failed");
  });
});

describe("reader initialisation", () => {
  const ok = (kind: "native" | "zxing"): InitResult => ({ ok: true, reader: { kind, read: async () => EMPTY } });
  it("uses native when it initialises", async () => {
    const init = vi.fn(async (k) => ok(k));
    const r = await initBestReader(init);
    expect(r.ok && r.reader.kind).toBe("native");
    expect(init).toHaveBeenCalledTimes(1);
  });
  it("falls to zxing when native has no API / formats / throws on init", async () => {
    for (const reason of ["no_api", "no_formats", "init_error"] as const) {
      const r = await initBestReader(async (k) => (k === "native" ? { ok: false, reason } : ok("zxing")));
      expect(r.ok && r.reader.kind).toBe("zxing");
    }
  });
  it("reports a failure when zxing cannot initialise either", async () => {
    const r = await initBestReader(async () => ({ ok: false, reason: "init_error" }));
    expect(r).toEqual({ ok: false, reason: "init_error" });
  });
});

describe("confirmDetection", () => {
  const boost = { text: "8909106018327", format: "ean_13" };
  it("needs the same valid GTIN twice within 1.5 s", () => {
    const a = confirmDetection(null, [boost], 1000);
    expect(a.accepted).toBeNull();
    const b = confirmDetection(a.pending, [boost], 2000);
    expect(b.accepted?.text).toBe("8909106018327");
  });
  it("does not accept after the window has passed", () => {
    const a = confirmDetection(null, [boost], 1000);
    expect(confirmDetection(a.pending, [boost], 2600).accepted).toBeNull();
  });
  it("a different code restarts confirmation", () => {
    const a = confirmDetection(null, [boost], 1000);
    const b = confirmDetection(a.pending, [{ text: "7622202818332", format: "ean_13" }], 1500);
    expect(b.accepted).toBeNull();
    expect(b.pending?.code).toBe("7622202818332");
  });
  it("ignores codes with a bad check digit and empty frames", () => {
    const bad = { text: "8909106018328", format: "ean_13" };
    expect(confirmDetection(null, [bad], 1).pending).toBeNull();
    const a = confirmDetection(null, [boost], 1000);
    expect(confirmDetection(a.pending, [], 1200).pending).toEqual(a.pending);
  });
});

const dom = (name: string) => Object.assign(new Error(name), { name });

describe("classifyCameraError", () => {
  it.each([
    ["NotAllowedError", "denied", true, "denied"],
    ["NotAllowedError", "prompt", true, "not_allowed"],
    ["NotAllowedError", "granted", true, "not_allowed"],
    ["NotAllowedError", "unknown", true, "not_allowed"],
    ["SecurityError", "unknown", true, "blocked_by_policy"],
    ["NotReadableError", "unknown", true, "cannot_start"],
    ["AbortError", "unknown", true, "cannot_start"],
    ["OverconstrainedError", "unknown", true, "no_rear_camera"],
    ["NotFoundError", "unknown", true, "no_rear_camera"],
    ["NotFoundError", "unknown", false, "no_camera"],
    ["TypeError", "unknown", true, "camera_error"],
  ] as const)("%s (permission %s, rear %s) → %s", (name, perm, rear, want) => {
    expect(classifyCameraError(dom(name), perm, rear)).toBe(want);
  });
  it("never reports a browser-unsupported cause for a getUserMedia error", () => {
    for (const n of ["NotAllowedError", "SecurityError", "NotReadableError", "AbortError", "OverconstrainedError", "NotFoundError", "TypeError", "Weird"])
      expect(classifyCameraError(dom(n), "unknown", true)).not.toBe("no_media_api");
  });
});

function fakeStream(facingMode?: string) {
  const stop = vi.fn();
  const track = { stop, getSettings: () => ({ facingMode }) };
  return { stream: { getTracks: () => [track], getVideoTracks: () => [track] } as unknown as MediaStream, stop };
}
function env(over: Partial<CameraEnv> & { gum?: ReturnType<typeof vi.fn> }): CameraEnv & { gum: ReturnType<typeof vi.fn> } {
  const gum = over.gum ?? vi.fn();
  return { isSecureContext: true, mediaDevices: { getUserMedia: gum }, permissions: null, ...over, gum } as CameraEnv & { gum: ReturnType<typeof vi.fn> };
}

describe("openCamera", () => {
  it("insecure context → 0 getUserMedia calls", async () => {
    const e = env({ isSecureContext: false });
    expect(await openCamera({ rear: true }, e)).toEqual({ ok: false, failure: "insecure" });
    expect(e.gum).not.toHaveBeenCalled();
  });
  it("no mediaDevices → 0 calls and no_media_api", async () => {
    const gum = vi.fn();
    const r = await openCamera({ rear: true }, { isSecureContext: true, mediaDevices: null, permissions: null });
    expect(r).toEqual({ ok: false, failure: "no_media_api" });
    expect(gum).not.toHaveBeenCalled();
  });
  it("asks for the rear camera with `exact`", async () => {
    const { stream } = fakeStream("environment");
    const e = env({ gum: vi.fn().mockResolvedValue(stream) });
    const r = await openCamera({ rear: true }, e);
    expect(r.ok && r.facing).toBe("environment");
    expect(e.gum.mock.calls[0][0].video.facingMode).toEqual({ exact: "environment" });
  });
  it("exact rejected with OverconstrainedError → exactly one call, no_rear_camera, no silent retry", async () => {
    const e = env({ gum: vi.fn().mockRejectedValue(dom("OverconstrainedError")) });
    expect(await openCamera({ rear: true }, e)).toEqual({ ok: false, failure: "no_rear_camera" });
    expect(e.gum).toHaveBeenCalledTimes(1);
  });
  it("a camera reporting facingMode 'user' is stopped and reported rear_unconfirmed", async () => {
    const { stream, stop } = fakeStream("user");
    const e = env({ gum: vi.fn().mockResolvedValue(stream) });
    expect(await openCamera({ rear: true }, e)).toEqual({ ok: false, failure: "rear_unconfirmed" });
    expect(stop).toHaveBeenCalled();
  });
  it("facingMode not reported → accepted (the satisfied exact constraint confirms it)", async () => {
    const { stream, stop } = fakeStream(undefined);
    const r = await openCamera({ rear: true }, env({ gum: vi.fn().mockResolvedValue(stream) }));
    expect(r.ok).toBe(true);
    expect(stop).not.toHaveBeenCalled();
  });
  it("rear:false sends no facingMode constraint and labels an unreported camera 'unknown'", async () => {
    const { stream } = fakeStream(undefined);
    const e = env({ gum: vi.fn().mockResolvedValue(stream) });
    const r = await openCamera({ rear: false }, e);
    expect(r.ok && r.facing).toBe("unknown");
    expect(e.gum.mock.calls[0][0].video.facingMode).toBeUndefined();
  });
  it("NotAllowedError uses the Permissions API to tell 'blocked' from 'unknown'", async () => {
    const blocked = env({ gum: vi.fn().mockRejectedValue(dom("NotAllowedError")), permissions: { query: async () => ({ state: "denied" }) } });
    expect(await openCamera({ rear: true }, blocked)).toEqual({ ok: false, failure: "denied" });
    const unknown = env({ gum: vi.fn().mockRejectedValue(dom("NotAllowedError")), permissions: { query: async () => Promise.reject(new TypeError("unsupported")) } });
    expect(await openCamera({ rear: true }, unknown)).toEqual({ ok: false, failure: "not_allowed" });
  });
});
