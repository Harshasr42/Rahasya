"use client";
// Recent A/B comparisons, kept ON THIS DEVICE (IndexedDB "rahasya-compare", memory fallback): the last 10, each a FULL
// comparison snapshot (both products as they were, the goal and the portion), so a comparison reopens with no network
// and survives deleting a recent product. No family or health data. Covered by privacy export and delete.
import { useEffect, useState } from "react";
import { z } from "zod";
import { MAX_SNAPSHOT_BYTES, SideZ, SnapshotZ, snapshotBytes } from "@/saved/snapshot";

export const HISTORY_MAX = 10;
/** A/B comparisons may hold any source on either side (packet, manual, catalogue, community, OFF). Sample never. */
export const HistorySnapshotZ = SnapshotZ.extend({ alternative: SideZ });
export const HistoryEntryZ = z.strictObject({ id: z.string().max(260), at: z.string().max(40), snapshot: HistorySnapshotZ });
export type HistoryEntry = z.infer<typeof HistoryEntryZ>;

export const comparisonId = (s: { original: { ref: string }; alternative: { ref: string } }) => `${s.original.ref}|${s.alternative.ref}`.slice(0, 260);

/** Pure: newest first, one per product pair, capped at 10; an oversized or invalid snapshot is not kept. */
export function addToHistory(list: HistoryEntry[], snapshot: unknown, at: string): HistoryEntry[] {
  const s = HistorySnapshotZ.safeParse(snapshot);
  if (!s.success || snapshotBytes(s.data) > MAX_SNAPSHOT_BYTES) return list;
  const id = comparisonId(s.data);
  return [{ id, at, snapshot: s.data }, ...list.filter((e) => e.id !== id)].slice(0, HISTORY_MAX);
}
export const validHistory = (x: unknown): HistoryEntry[] => (Array.isArray(x) ? x.filter((e) => HistoryEntryZ.safeParse(e).success).slice(0, HISTORY_MAX) : []);

// ---------------------------------------------------------------- storage
const DB = "rahasya-compare";
const STORE = "history";
const KEY = "list";
type Backend = { get(): Promise<unknown>; put(items: HistoryEntry[]): Promise<void>; clear(): Promise<void> };

function idb(): Backend | null {
  if (typeof indexedDB === "undefined") return null;
  const run = <T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>) =>
    new Promise<T>((res, rej) => {
      const o = indexedDB.open(DB, 1);
      o.onupgradeneeded = () => o.result.createObjectStore(STORE);
      o.onerror = () => rej(o.error);
      o.onsuccess = () => {
        const db = o.result;
        const t = db.transaction(STORE, mode);
        const req = fn(t.objectStore(STORE));
        t.oncomplete = () => (db.close(), res(req.result));
        t.onerror = t.onabort = () => (db.close(), rej(t.error ?? req.error));
      };
    });
  return {
    get: () => run("readonly", (s) => s.get(KEY)),
    put: async (items) => void (await run("readwrite", (s) => s.put(items, KEY))),
    clear: async () => void (await run("readwrite", (s) => s.clear())),
  };
}
function memory(): Backend {
  let items: HistoryEntry[] = [];
  return { get: async () => items, put: async (v) => void (items = v), clear: async () => void (items = []) };
}
let backend: Backend | null = null;
const be = () => (backend ??= idb() ?? memory());
/** Tests only. */
export const _memoryHistory = () => void (backend = memory());

const listeners = new Set<() => void>();
const changed = () => listeners.forEach((f) => f());

export async function listComparisons(): Promise<HistoryEntry[]> {
  try {
    return validHistory(await be().get());
  } catch {
    return [];
  }
}
/** Never throws; false when the device refused to store it. */
export async function recordComparison(snapshot: unknown, now = new Date()): Promise<boolean> {
  try {
    const list = await listComparisons();
    const next = addToHistory(list, snapshot, now.toISOString());
    if (next === list) return false;
    await be().put(next);
    changed();
    return true;
  } catch {
    return false;
  }
}
export async function deleteComparison(id: string): Promise<void> {
  try {
    await be().put((await listComparisons()).filter((e) => e.id !== id));
    changed();
  } catch {
    /* nothing to delete */
  }
}
export async function clearComparisons(): Promise<boolean> {
  try {
    await be().clear();
    changed();
    return true;
  } catch {
    return false;
  }
}

export function useComparisons(): HistoryEntry[] | null {
  const [list, setList] = useState<HistoryEntry[] | null>(null);
  useEffect(() => {
    let live = true;
    const load = () => void listComparisons().then((l) => live && setList(l));
    load();
    listeners.add(load);
    return () => {
      live = false;
      listeners.delete(load);
    };
  }, []);
  return list;
}
