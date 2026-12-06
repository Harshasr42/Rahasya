// Test double for the camera: records every getUserMedia request and every track.stop(), and serves a canvas stream
// (so the page really gets frames). It proves the PAGE's behaviour; it does not prove real camera hardware.
import type { Page } from "@playwright/test";

export type CamStep = { reject?: string; facing?: string };
export interface CamOpts {
  /** One entry per getUserMedia call; the last entry repeats. */
  script: CamStep[];
  /** Permissions API answer for the "camera" permission; undefined = the API throws (unsupported). */
  permission?: "denied" | "prompt" | "granted";
}

export async function installCamera(page: Page, o: CamOpts) {
  await page.addInitScript((o) => {
    const w = window as unknown as { __calls: string[]; __stopped: number };
    w.__calls = [];
    w.__stopped = 0;
    const make = (facing?: string) => {
      const c = document.createElement("canvas");
      c.width = 640;
      c.height = 480;
      const ctx = c.getContext("2d")!;
      const paint = () => {
        ctx.fillStyle = "#777";
        ctx.fillRect(0, 0, 640, 480);
      };
      paint();
      setInterval(paint, 100);
      const s = c.captureStream(10);
      const t = s.getVideoTracks()[0];
      const stop = t.stop.bind(t);
      t.stop = () => {
        w.__stopped++;
        stop();
      };
      if (facing !== undefined) {
        const gs = t.getSettings.bind(t);
        t.getSettings = () => ({ ...gs(), facingMode: facing });
      }
      return s;
    };
    const gum = async (constraints: unknown) => {
      w.__calls.push(JSON.stringify(constraints));
      const step = o.script[Math.min(w.__calls.length - 1, o.script.length - 1)];
      if (step.reject) throw new DOMException("stub", step.reject);
      return make(step.facing);
    };
    Object.defineProperty(navigator, "mediaDevices", { value: { getUserMedia: gum }, configurable: true });
    Object.defineProperty(navigator, "permissions", {
      value: { query: async () => (o.permission ? { state: o.permission } : Promise.reject(new TypeError("unsupported"))) },
      configurable: true,
    });
  }, o);
}

export const camCalls = (page: Page) => page.evaluate(() => (window as unknown as { __calls: string[] }).__calls);
export const camStopped = (page: Page) => page.evaluate(() => (window as unknown as { __stopped: number }).__stopped);
