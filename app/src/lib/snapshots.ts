"use client";
// Saved products as FULL snapshots on this device (IndexedDB), so a saved product reopens with no network.
// A snapshot holds only the product record (identity, nutrition, provenance, ingredients), the sanity result at save
// time and two dates. No family or health data, no photos. Memory fallback when IndexedDB is unavailable.
import type { Current } from "./productView";
import type { SanityResult } from "@/nutrition/sanity";
import type { Portion } from "@/types/nutrition";

export interface Snapshot {
  v: 1;
  /** keyOf(recent entry): "<kind>:<ref>" */
  key: string;
  current: Current;
  sanity: Pick<SanityResult, "state" | "version"> | null;
  sample: boolean;
  savedAt: string;
  /** "Save Calculation": the portion the user chose, restored when the product is reopened. */
  portion?: Portion;
}

const KEY_RULE = /^(scan|barcode|catalogue|sample|local):[\w:-]{1,80}$/;
export function isValidSnapshot(x: unknown): x is Snapshot {
  if (!x || typeof x !== "object") return false;
  const s = x as Snapshot;
  return (
    s.v === 1 &&
    typeof s.key === "string" &&
    KEY_RULE.test(s.key) &&
    typeof s.savedAt === "string" &&
    typeof s.sample === "boolean" &&
    !!s.current &&
    typeof s.current === "object" &&
    !!s.current.product &&
    Array.isArray(s.current.nutrients)
  );
}

export function makeSnapshot(key: string, current: Current, sanity: SanityResult | null, sample: boolean, now = new Date(), portion?: Portion): Snapshot {
  return { v: 1, key, current: structuredClone(current), sanity: sanity ? { state: sanity.state, version: sanity.version } : null, sample, savedAt: now.toISOString(), ...(portion ? { portion: structuredClone(portion) } : {}) };
}

// ---------------------------------------------------------------- storage
interface Backend {
  get(key: string): Promise<unknown>;
  put(s: Snapshot): Promise<void>;
  del(key: string): Promise<void>;
  clear(): Promise<void>;
}
const DB = "rahasya-saved";
const STORE = "snapshots";

function idb(): Backend | null {
  if (typeof indexedDB === "undefined") return null;
  const run = <T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>) =>
    new Promise<T>((res, rej) => {
      const o = indexedDB.open(DB, 1);
      o.onupgradeneeded = () => o.result.createObjectStore(STORE, { keyPath: "key" });
      o.onerror = () => rej(o.error);
      o.onsuccess = () => {
        const db = o.result;
        const t = db.transaction(STORE, mode);
        const req = fn(t.objectStore(STORE));
        // Resolve on commit, not on request success: the copy must survive an immediate reload or going offline.
        t.oncomplete = () => (db.close(), res(req.result));
        t.onerror = t.onabort = () => (db.close(), rej(t.error ?? req.error));
      };
    });
  return {
    get: (k) => run("readonly", (s) => s.get(k)),
    put: async (v) => void (await run("readwrite", (s) => s.put(v))),
    del: async (k) => void (await run("readwrite", (s) => s.delete(k))),
    clear: async () => void (await run("readwrite", (s) => s.clear())),
  };
}
function memory(): Backend {
  const m = new Map<string, Snapshot>();
  return { get: async (k) => m.get(k), put: async (v) => void m.set(v.key, v), del: async (k) => void m.delete(k), clear: async () => m.clear() };
}
let backend: Backend | null = null;
const be = () => (backend ??= idb() ?? memory());
/** Tests only. */
export const _memoryBackend = () => void (backend = memory());

/** null when missing, unreadable or tampered with. Never throws. */
export async function getSnapshot(key: string): Promise<Snapshot | null> {
  try {
    const s = await be().get(key);
    return isValidSnapshot(s) && s.key === key ? s : null;
  } catch {
    return null;
  }
}
/** false when the device refused to store it (the UI must not claim it is offline-ready). */
export async function putSnapshot(s: Snapshot): Promise<boolean> {
  try {
    await be().put(s);
    return true;
  } catch {
    return false;
  }
}
export async function deleteSnapshot(key: string): Promise<void> {
  try {
    await be().del(key);
  } catch {
    /* nothing to delete */
  }
}
export async function clearSnapshots(): Promise<boolean> {
  try {
    await be().clear();
    return true;
  } catch {
    return false;
  }
}
