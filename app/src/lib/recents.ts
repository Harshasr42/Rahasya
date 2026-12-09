"use client";
// Recently checked + saved products, kept ON THIS DEVICE (localStorage). Only the minimum is stored: a reference to
// reopen the product (DB scan id, barcode, catalogue id or sample name), a label and a time. No photos, no values,
// no personal data. This is not a server save: the UI says "on this device". (Server-side saved products need
// migration 0003, which is not yet approved.)
import { FIXTURES_ENABLED } from "@/fixtures/gate";
import { useSyncExternalStore } from "react";
import { clearSnapshots, deleteSnapshot } from "./snapshots";

/** "local": typed by the user and held on this device only; it reopens from its saved snapshot. */
export type RecentKind = "scan" | "barcode" | "catalogue" | "sample" | "local";
export interface RecentEntry {
  kind: RecentKind;
  /** scan uuid | barcode digits | catalogue id | sample name */
  ref: string;
  label: string;
  /** ISO time the user last opened it. */
  at: string;
  /** ISO time RAHASYA last actually retrieved/verified the product's data (null = not recorded). */
  checkedAt: string | null;
  saved: boolean;
  sample: boolean;
  /** The family member this check was for (a random on-device id), when one was chosen. Never a log. */
  for?: string;
}

export const RECENTS_MAX = 12;
const KEY = "rahasya.recents.v1";
export const keyOf = (e: Pick<RecentEntry, "kind" | "ref">) => `${e.kind}:${e.ref}`;

const REF_RULE: Record<RecentKind, RegExp> = {
  scan: /^[0-9a-f-]{36}$/i,
  barcode: /^\d{8,14}$/,
  catalogue: /^[\w:-]{1,80}$/,
  sample: /^[a-z]{1,20}$/,
  local: /^[0-9a-f-]{36}$/i,
};
export function isValidEntry(e: unknown): e is RecentEntry {
  if (!e || typeof e !== "object") return false;
  const x = e as RecentEntry;
  return (
    typeof x.kind === "string" &&
    x.kind in REF_RULE &&
    typeof x.ref === "string" &&
    REF_RULE[x.kind].test(x.ref) &&
    typeof x.label === "string" &&
    x.label.length <= 200 &&
    typeof x.at === "string" &&
    typeof x.saved === "boolean"
  );
}

/** Newest first, one entry per product; the saved flag survives re-opening. Unsaved entries beyond the cap drop off. */
export function addRecent(list: RecentEntry[], e: Omit<RecentEntry, "saved"> & { saved?: boolean }): RecentEntry[] {
  const prev = list.find((x) => keyOf(x) === keyOf(e));
  const next: RecentEntry = { ...e, saved: e.saved ?? prev?.saved ?? false };
  const rest = list.filter((x) => keyOf(x) !== keyOf(e));
  const merged = [next, ...rest];
  const saved = merged.filter((x) => x.saved);
  const unsaved = merged.filter((x) => !x.saved).slice(0, Math.max(0, RECENTS_MAX - saved.length));
  return merged.filter((x) => saved.includes(x) || unsaved.includes(x));
}
export const toggleSaved = (list: RecentEntry[], key: string): RecentEntry[] => list.map((x) => (keyOf(x) === key ? { ...x, saved: !x.saved } : x));
export const removeRecent = (list: RecentEntry[], key: string): RecentEntry[] => list.filter((x) => keyOf(x) !== key);

// ---- device store ----
let cache: RecentEntry[] | null = null;
const listeners = new Set<() => void>();
const EMPTY: RecentEntry[] = [];
function read(): RecentEntry[] {
  if (cache) return cache;
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? "[]") as unknown;
    cache = Array.isArray(raw) ? raw.filter(isValidEntry).filter((e) => FIXTURES_ENABLED || !e.sample) : [];
  } catch {
    cache = []; // private mode / blocked storage: works for this session only
  }
  return cache;
}
/** Returns false when the device refused to store it (the UI must not claim it was saved). */
export function writeRecents(next: RecentEntry[]): boolean {
  cache = next;
  listeners.forEach((l) => l());
  try {
    localStorage.setItem(KEY, JSON.stringify(next));
    return true;
  } catch {
    return false;
  }
}
const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};
export function useRecents(): RecentEntry[] {
  return useSyncExternalStore(subscribe, read, () => EMPTY);
}
export function recordRecent(e: Omit<RecentEntry, "saved" | "at"> & { at?: string }): boolean {
  return writeRecents(addRecent(read(), { ...e, at: e.at ?? new Date().toISOString() }));
}
export function setSaved(key: string, saved: boolean): boolean {
  const cur = read();
  const hit = cur.find((x) => keyOf(x) === key);
  if (!hit || hit.saved === saved) return true;
  if (!saved) void deleteSnapshot(key);
  return writeRecents(toggleSaved(cur, key));
}
export function forgetRecent(key: string): boolean {
  void deleteSnapshot(key);
  return writeRecents(removeRecent(read(), key));
}
/** "Clear all" on the Saved page: un-stars everything and deletes every offline snapshot. History stays. */
export async function clearSaved(): Promise<boolean> {
  const ok = await clearSnapshots();
  return writeRecents(read().map((x) => (x.saved ? { ...x, saved: false } : x))) && ok;
}
