// The shop's own price list on this device: packets by barcode and loose items, { name, category, price } ONLY (never a
// customer phone number or bill). A Map answers repeat lookups in memory (well under 20 ms); IndexedDB keeps it across
// reloads. The persistence backend is injectable, so the logic is testable without a browser.
import { LooseKeyZ, PERS, type StoreItem } from "./basket";
import { hasIdb, retailTx } from "./db";

export const CACHE_MAX = 5000;

export interface ItemBackend {
  loadAll(): Promise<StoreItem[]>;
  put(item: StoreItem): Promise<void>;
  del(barcode: string): Promise<void>;
}

export const memoryItemBackend = (): ItemBackend => {
  const m = new Map<string, StoreItem>();
  return { loadAll: async () => [...m.values()], put: async (i) => void m.set(i.barcode, i), del: async (b) => void m.delete(b) };
};

export function idbItemBackend(db: string): ItemBackend | null {
  if (!hasIdb()) return null;
  return {
    loadAll: async () => (await retailTx(db, ["items"], "readonly", (s) => s("items").getAll() as IDBRequest<StoreItem[]>)) ?? [],
    put: async (i) => void (await retailTx(db, ["items"], "readwrite", (s) => s("items").put(i))),
    del: async (b) => void (await retailTx(db, ["items"], "readwrite", (s) => s("items").delete(b))),
  };
}

const valid = (i: unknown): i is StoreItem => {
  const x = i as StoreItem;
  if (!x || typeof x.name !== "string" || !x.name || x.name.length > 60 || typeof x.category !== "string" || !Number.isInteger(x.pricePaise) || x.pricePaise < 0) return false;
  return x.per === undefined ? /^\d{8,14}$/.test(x.barcode) : PERS.includes(x.per) && LooseKeyZ.safeParse(x.barcode).success;
};

export type CacheResult = { ok: true } | { ok: false; reason: "storage" | "invalid" };

export function createItemCache(backend: ItemBackend | null) {
  const map = new Map<string, StoreItem>();
  return {
    /** Fill memory from disk. A price saved while this was reading is newer and stays. */
    async load(): Promise<CacheResult> {
      if (!backend) return { ok: true };
      try {
        for (const i of (await backend.loadAll()).filter(valid)) if (!map.has(i.barcode)) map.set(i.barcode, i);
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
      const out: string[] = [];
      while (map.size > CACHE_MAX) {
        const oldest = map.keys().next().value as string;
        map.delete(oldest);
        out.push(oldest);
      }
      try {
        await backend?.put(item);
        for (const b of out) await backend?.del(b);
        return { ok: true };
      } catch {
        return { ok: false, reason: "storage" }; // memory copy still serves this session
      }
    },
    async forget(barcode: string): Promise<CacheResult> {
      map.delete(barcode);
      try {
        await backend?.del(barcode);
        return { ok: true };
      } catch {
        return { ok: false, reason: "storage" };
      }
    },
  };
}
export type ItemCache = ReturnType<typeof createItemCache>;
