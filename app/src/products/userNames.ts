"use client";
// Names the user typed for records that arrive without one ("Name not in record"). Kept on this device only, keyed by
// barcode, always shown with "added by you" — never sent to a server or mixed into a source record.
import { useSyncExternalStore } from "react";

const KEY = "rahasya.userNames.v1";
const MAX_LEN = 80;
const MAX_ENTRIES = 300;
type Names = Record<string, { name: string; addedAt: string }>;

let cache: Names | null = null;
const listeners = new Set<() => void>();

function read(): Names {
  if (cache) return cache;
  try {
    const raw = localStorage.getItem(KEY);
    const parsed = raw ? (JSON.parse(raw) as unknown) : {};
    cache = {};
    // Tamper check: keep only well-formed entries.
    if (parsed && typeof parsed === "object")
      for (const [k, v] of Object.entries(parsed as Record<string, unknown>)) {
        const e = v as { name?: unknown; addedAt?: unknown };
        if (/^\d{4,14}$/.test(k) && typeof e?.name === "string" && e.name.trim() && typeof e.addedAt === "string") cache[k] = { name: e.name.slice(0, MAX_LEN), addedAt: e.addedAt };
      }
  } catch {
    cache = {};
  }
  return cache;
}

export const cleanUserName = (s: string) => s.replace(/[\u0000-\u001f<>]/g, "").replace(/\s+/g, " ").trim().slice(0, MAX_LEN);

/** Save (or with an empty name, remove) the user's own name for a barcode. Returns false if storage is unavailable. */
export function setUserName(barcode: string, name: string, now = new Date()): boolean {
  if (!/^\d{4,14}$/.test(barcode)) return false;
  const next = { ...read() };
  const clean = cleanUserName(name);
  if (clean) next[barcode] = { name: clean, addedAt: now.toISOString() };
  else delete next[barcode];
  const keys = Object.keys(next);
  if (keys.length > MAX_ENTRIES) keys.sort((a, b) => next[a].addedAt.localeCompare(next[b].addedAt)).slice(0, keys.length - MAX_ENTRIES).forEach((k) => delete next[k]);
  cache = next;
  listeners.forEach((l) => l());
  try {
    localStorage.setItem(KEY, JSON.stringify(next));
    return true;
  } catch {
    return false;
  }
}

export function getUserName(barcode: string | null | undefined): string | null {
  return barcode ? (read()[barcode]?.name ?? null) : null;
}

const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};
export function useUserName(barcode: string | null | undefined): string | null {
  return useSyncExternalStore(subscribe, () => getUserName(barcode), () => null);
}

/** Test hook: forget the in-memory copy. */
export function _resetUserNames() {
  cache = null;
}
