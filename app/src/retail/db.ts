// The counter's own database on this device: the shop's price list, open and held bills, and paid bills (30 days).
// No customer data exists in any of these shapes. Version 1 had only "items"; the upgrade adds stores, never removes one.
const VERSION = 2;
export type RetailStore = "items" | "open" | "bills";
const KEY: Record<RetailStore, string> = { items: "barcode", open: "id", bills: "id" };

export function upgradeStores(db: IDBDatabase): void {
  for (const [name, keyPath] of Object.entries(KEY)) if (!db.objectStoreNames.contains(name)) db.createObjectStore(name, { keyPath });
}

/** Sample mode has its own database, so demo prices and bills never mix with the shop's. */
export const dbName = (sample: boolean) => (sample ? "rahasya-retail-sample" : "rahasya-retail");

export const hasIdb = () => typeof indexedDB !== "undefined";

/** One open connection per database: a save right before the app closes must not wait for the database to open. */
const connections = new Map<string, Promise<IDBDatabase>>();
function connect(name: string): Promise<IDBDatabase> {
  const open = connections.get(name);
  if (open) return open;
  const forget = () => connections.delete(name);
  const p = new Promise<IDBDatabase>((res, rej) => {
    const r = indexedDB.open(name, VERSION);
    r.onupgradeneeded = () => upgradeStores(r.result);
    r.onerror = () => (forget(), rej(r.error));
    r.onsuccess = () => {
      const db = r.result;
      db.onclose = forget; // the browser closed it (storage cleared): the next call opens it again
      db.onversionchange = () => (forget(), db.close()); // a newer version of the app needs to upgrade it
      res(db);
    };
  });
  connections.set(name, p);
  return p;
}

/** One transaction. Resolves on commit, so what was saved survives closing the app next. */
export async function retailTx<T>(name: string, stores: RetailStore[], mode: IDBTransactionMode, fn: (s: (store: RetailStore) => IDBObjectStore) => IDBRequest<T> | null): Promise<T | undefined> {
  const db = await connect(name);
  return new Promise((res, rej) => {
    const t = db.transaction(stores, mode);
    const req = fn((s) => t.objectStore(s));
    t.oncomplete = () => res(req?.result);
    t.onerror = t.onabort = () => rej(t.error ?? req?.error);
  });
}
