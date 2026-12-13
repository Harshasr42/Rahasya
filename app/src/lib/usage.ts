// Usage measurement — PARKED (Phase B). No-op stub so callers compile: consent is off, nothing is queued or sent.
// The real queue (consent, device key, /api/usage) replaces this file when Phase B resumes.
import type { EventName, StepFor } from "@/usage/events";

export const consentGiven = (): boolean => false;

/** Does nothing while Phase B is parked. */
export function track<E extends EventName>(e: E, extra?: { step?: StepFor<E>; edits?: number }): void {
  void e;
  void extra;
}
