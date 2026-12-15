// Local store-item cache: barcode → { name, category, price } ONLY (never a customer phone number or bill).
// A Map answers repeat lookups in memory (well under 20 ms); IndexedDB keeps it across reloads. The persistence
// backend is injectable, so the logic is testable without a browser. Same open/transaction pattern as src/family/store.ts.
import type { StoreItem } from "./basket";

const DB = "rahasya-retail";
const STORE = "items";
export const CACHE_MAX = 500;

export interface ItemBackend {
  loadAll(): Promise<StoreItem[]>;
  put(item: StoreItem): Promise<void>;
}

export const memoryItemBackend = (): ItemBackend => {
  const m = new Map<string, StoreItem>();
  return { loadAll: async () => [...m.values()], put: async (i) => void m.set(i.barcode, i) };
};

export function idbItemBackend(): ItemBackend | null {
  if (typeof indexedDB === "undefined") return null;
  const open = () =>
    new Promise<IDBDatabase>((res, rej) => {
      const r = indexedDB.open(DB, 1);
      r.onupgradeneeded = () => r.result.createObjectStore(STORE, { keyPath: "barcode" });
      r.onsuccess = () => res(r.result);
      r.onerror = () => rej(r.error);
    });
  const tx = async <T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>) => {
    const db = await open();
    try {
      return await new Promise<T>((res, rej) => {
        const t = db.transaction(STORE, mode);
        const req = fn(t.objectStore(STORE));
        t.oncomplete = () => res(req.result);
        t.onerror = t.onabort = () => rej(t.error ?? req.error);
      });
    } finally {
      db.close();
    }
  };
  return { loadAll: () => tx("readonly", (s) => s.getAll() as IDBRequest<StoreItem[]>), put: async (i) => void (await tx("readwrite", (s) => s.put(i))) };
}

const valid = (i: unknown): i is StoreItem => {
  const x = i as StoreItem;
  return !!x && /^\d{8,14}$/.test(x.barcode) && typeof x.name === "string" && x.name.length > 0 && x.name.length <= 60 && typeof x.category === "string" && Number.isInteger(x.pricePaise) && x.pricePaise >= 0;
};

export type CacheResult = { ok: true } | { ok: false; reason: "storage" | "invalid" };

export function createItemCache(backend: ItemBackend | null) {
  const map = new Map<string, StoreItem>();
  return {
    /** Fill memory from disk. A failed read leaves the cache empty: lookups just fall back to the item master. */
    async load(): Promise<CacheResult> {
      if (!backend) return { ok: true };
      try {
        for (const i of (await backend.loadAll()).filter(valid).slice(0, CACHE_MAX)) map.set(i.barcode, i);
        return { ok: true };
      } catch {
        return { ok: false, reason: "storage" };
      }
    },
    get: (barcode: string): StoreItem | undefined => map.get(barcode),
    all: (): StoreItem[] => [...map.values()],
    async remember(item: StoreItem): Promise<CacheResult> {
      if (!valid(item)) return { ok: false, reason: "invalid" };
      map.delete(item.barcode);
      map.set(item.barcode, item);
      while (map.size > CACHE_MAX) map.delete(map.keys().next().value as string); // oldest out
      try {
        await backend?.put(item);
        return { ok: true };
      } catch {
        return { ok: false, reason: "storage" }; // memory copy still serves this session
      }
    },
  };
}
export type ItemCache = ReturnType<typeof createItemCache>;
