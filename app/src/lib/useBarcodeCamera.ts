"use client";
// The ONE owner of a barcode-scanning camera session, shared by the Barcode screen and the Retail scan sheet:
// stream, tracks, timers, reader and listeners all live here, so both screens behave (and fail) identically.
import { useCallback, useEffect, useRef, useState } from "react";
import {
  type CameraFailure,
  confirmDetection,
  dropRepeat,
  type Facing,
  initBestReader,
  initReader,
  nextReaderState,
  openCamera,
  type Pending,
  type ReaderKind,
  type ReaderState,
} from "./barcodeReader";

export type CamState = "off" | "starting" | "on" | "paused" | "no_frames" | "reader_failed" | CameraFailure;

/** Failures the user can try again (the others are properties of the page/browser, not of this attempt). */
export const canRetry = (s: CamState) => s !== "insecure" && s !== "no_media_api" && s !== "off" && s !== "starting" && s !== "on";
/** Where choosing a different camera is the user's explicit option. */
export const offersAvailableCamera = (s: CamState) => s === "no_rear_camera" || s === "rear_unconfirmed";
export const isProblem = (s: CamState) => s !== "off" && s !== "starting" && s !== "on";
export const camMessageKey = (s: CamState) => `barcode.cam.${s}`;

export const WATCHDOG_MS = 5000;
export const HINT_MS = 10000;

export interface Detection {
  format: string;
  reader: ReaderKind;
}

/**
 * `continuous`: the camera stays on after a code (the shop counter). `paused`: keep the picture but take no codes; what
 * is in view is still noticed, so a packet left there is not counted again afterwards.
 */
export function useBarcodeCamera({ onCode, continuous = false, paused = false }: { onCode: (code: string, detection: Detection) => void; continuous?: boolean; paused?: boolean }) {
  const [state, setState] = useState<CamState>("off");
  const [facing, setFacing] = useState<Facing>("unknown");
  const [reader, setReader] = useState<ReaderKind | null>(null);
  const [hint, setHint] = useState(false);
  const videoRef = useRef<HTMLVideoElement>(null);
  const cb = useRef(onCode);
  useEffect(() => {
    cb.current = onCode;
  }, [onCode]);
  const hold = useRef(paused);
  useEffect(() => {
    hold.current = paused;
  }, [paused]);

  /** Bumped by every release: an async step that finds a different value belongs to a dead session and must stop. */
  const session = useRef(0);
  const stream = useRef<MediaStream | null>(null);
  const timers = useRef<number[]>([]);
  const tickTimer = useRef<number | null>(null);
  const listeners = useRef<(() => void)[]>([]);

  const release = useCallback(() => {
    session.current++;
    timers.current.forEach((t) => window.clearTimeout(t));
    timers.current = [];
    if (tickTimer.current) window.clearTimeout(tickTimer.current);
    tickTimer.current = null;
    listeners.current.forEach((f) => f());
    listeners.current = [];
    stream.current?.getTracks().forEach((t) => t.stop());
    stream.current = null;
    if (videoRef.current) videoRef.current.srcObject = null;
  }, []);

  const stop = useCallback(
    (next: CamState = "off") => {
      release();
      setHint(false);
      setState(next);
    },
    [release],
  );

  // Leaving the screen always releases the camera (also while permission is still being asked: see `live()` below).
  useEffect(() => release, [release]);

  const start = useCallback(
    async (rear = true) => {
      release();
      const mine = session.current;
      const live = () => session.current === mine;
      setHint(false);
      setReader(null);
      setState("starting");

      const opened = await openCamera({ rear });
      if (!live()) return void (opened.ok && opened.stream.getTracks().forEach((t) => t.stop()));
      if (!opened.ok) return setState(opened.failure);
      const dropStream = () => opened.stream.getTracks().forEach((t) => t.stop());

      const init = await initBestReader();
      if (!live()) return dropStream();
      const video = videoRef.current;
      if (!init.ok || !video) {
        dropStream();
        return setState(init.ok ? "camera_error" : "reader_failed");
      }
      let rd = init.reader;

      stream.current = opened.stream;
      setFacing(opened.facing);
      setReader(rd.kind);
      video.srcObject = opened.stream;
      try {
        await video.play();
      } catch {
        if (live()) stop("no_frames");
        return;
      }
      if (!live()) return;
      setState("on");

      // The browser/OS ended the camera (iOS backgrounding, unplugged, permission revoked): say so, never go on staring at black.
      for (const track of opened.stream.getTracks()) {
        const ended = () => live() && stop("paused");
        track.addEventListener("ended", ended);
        listeners.current.push(() => track.removeEventListener("ended", ended));
      }
      const hidden = () => document.hidden && live() && stop("paused");
      document.addEventListener("visibilitychange", hidden);
      listeners.current.push(() => document.removeEventListener("visibilitychange", hidden));

      // Camera "on" but no picture: caught here, not left as a live-looking viewfinder.
      timers.current.push(window.setTimeout(() => live() && !(video.videoWidth > 0 && video.readyState >= 2) && stop("no_frames"), WATCHDOG_MS));
      timers.current.push(window.setTimeout(() => live() && setHint(true), HINT_MS));

      let rs: ReaderState = { kind: rd.kind, errors: 0 };
      let pending: Pending | null = null;
      let last: Pending | null = null;
      const tick = async () => {
        if (!live()) return;
        if (video.readyState >= 2) {
          const out = await rd.read(video);
          if (!live()) return;
          const step = nextReaderState(rs, out);
          rs = step.state;
          if (step.action === "reader_failed") return stop("reader_failed");
          if (step.action === "switch_to_zxing") {
            const z = await initReader("zxing");
            if (!live()) return;
            if (!z.ok) return stop("reader_failed");
            rd = z.reader;
            setReader("zxing");
          } else if (out.k === "frame") {
            const now = Date.now();
            const seen = dropRepeat(last, out.hits, now);
            last = seen.last;
            const c = hold.current ? { accepted: null, pending: null } : confirmDetection(pending, seen.hits, now);
            pending = c.pending;
            if (c.accepted) {
              const detection = { format: c.accepted.format, reader: rd.kind };
              if (continuous) {
                last = { code: c.accepted.text, at: now };
                timers.current.forEach((x) => window.clearTimeout(x)); // it reads: no "not reading yet?" hint
                setHint(false);
                cb.current(c.accepted.text, detection);
                if (live()) tickTimer.current = window.setTimeout(tick, 250);
                return;
              }
              stop("off");
              cb.current(c.accepted.text, detection); // exactly once: the session is already released
              return;
            }
          }
        }
        if (live()) tickTimer.current = window.setTimeout(tick, rd.kind === "native" ? 250 : 400);
      };
      void tick();
    },
    [release, stop, continuous],
  );

  const chooseAvailableCamera = useCallback(() => start(false), [start]);

  return { state, facing, reader, hint, videoRef, start, stop, chooseAvailableCamera };
}
