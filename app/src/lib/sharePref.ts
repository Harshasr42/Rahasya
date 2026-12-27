"use client";
// Whether label values that pass every check are shared with other RAHASYA users (owner decision: on, with an off switch
// in Privacy). If this device can't tell us the choice, nothing is shared.
import { useSyncExternalStore } from "react";

export const SHARE_KEY = "rahasya.shareLabels.v1";
const listeners = new Set<() => void>();
/** The choice made while storage refuses writes: it holds until the tab closes. */
let session: boolean | null = null;

export function sharingOn(): boolean {
  if (session !== null) return session;
  try {
    return localStorage.getItem(SHARE_KEY) !== "off";
  } catch {
    return false;
  }
}
/** false when the device could not keep the choice (it still holds for this tab). */
export function setSharing(on: boolean): boolean {
  let kept = true;
  try {
    localStorage.setItem(SHARE_KEY, on ? "on" : "off");
    session = null;
  } catch {
    session = on;
    kept = false;
  }
  listeners.forEach((l) => l());
  return kept;
}
const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => void listeners.delete(l);
};
export const useSharing = () => useSyncExternalStore(subscribe, sharingOn, () => false);
