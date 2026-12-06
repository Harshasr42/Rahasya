"use client";
// The photos of ONE entry session, held in memory only: the original File (kept unaltered as evidence) and the
// prepared JPEG that is uploaded. Nothing here is ever written to localStorage/sessionStorage or logged; the entry
// contract and app state hold only the `localRef` strings. clear() releases every object URL and reference.
import type { PhotoSlot } from "./photoTypes";

interface Item {
  slot: PhotoSlot;
  original: File;
  prepared: Blob;
  url: string | null;
}
const items = new Map<string, Item>();

export function put(slot: PhotoSlot, original: File, prepared: Blob): string {
  for (const [ref, it] of items) if (it.slot === slot) remove(ref); // replacing a slot releases the old photo first
  const ref = crypto.randomUUID();
  items.set(ref, { slot, original, prepared, url: null });
  return ref;
}
export const has = (ref: string) => items.has(ref);
export const getPrepared = (ref: string): Blob | null => items.get(ref)?.prepared ?? null;
export const getOriginal = (ref: string): File | null => items.get(ref)?.original ?? null;
export const refFor = (slot: PhotoSlot): string | null => [...items].find(([, it]) => it.slot === slot)?.[0] ?? null;
export const size = () => items.size;

/** One object URL per prepared photo, made on first use. Originals never get one. null when the ref is gone. */
export function previewUrl(ref: string): string | null {
  const it = items.get(ref);
  if (!it) return null;
  it.url ??= URL.createObjectURL(it.prepared);
  return it.url;
}

export function remove(ref: string) {
  const it = items.get(ref);
  if (it?.url) URL.revokeObjectURL(it.url);
  items.delete(ref);
}

/** End of the photo session: leave the screen, page hide, a new entry. */
export function clear() {
  for (const ref of [...items.keys()]) remove(ref);
}
