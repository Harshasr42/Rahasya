import { describe, expect, it } from "vitest";
import en from "@/messages/en.json";
import { camMessageKey, canRetry, isProblem, offersAvailableCamera, type CamState } from "./useBarcodeCamera";

const ALL: CamState[] = [
  "off", "starting", "on", "paused", "insecure", "no_media_api", "denied", "not_allowed", "blocked_by_policy",
  "cannot_start", "no_camera", "no_rear_camera", "rear_unconfirmed", "no_frames", "reader_failed", "camera_error",
];

describe("camera states", () => {
  it("every problem state has an English message", () => {
    const cam = (en.barcode as unknown as { cam: Record<string, string> }).cam;
    for (const s of ALL.filter(isProblem)) expect(cam[camMessageKey(s).replace("barcode.cam.", "")], s).toBeTruthy();
  });
  it("no message makes a blanket 'browser can’t read barcodes' claim", () => {
    const cam = (en.barcode as unknown as { cam: Record<string, string> }).cam;
    for (const m of Object.values(cam)) expect(m).not.toMatch(/can’t read barcodes/i);
  });
  it("only page/browser-level failures are not retryable", () => {
    expect(ALL.filter((s) => isProblem(s) && !canRetry(s)).sort()).toEqual(["insecure", "no_media_api"]);
  });
  it("another camera is offered only when the back camera is the problem", () => {
    expect(ALL.filter(offersAvailableCamera).sort()).toEqual(["no_rear_camera", "rear_unconfirmed"]);
  });
});
