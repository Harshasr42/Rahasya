"use client";
// On-device family store (docs/family-data.md). IndexedDB when available, memory otherwise (private windows).
// Family names and health information never leave this module except through the user's own export.
// Nothing here is sent to AI, logs, analytics or the service worker.
import { useSyncExternalStore } from "react";
import { amountsFor } from "./amounts";
import { localDay, newId, type LogEntry, type Member, type MemberField, type PersonalReference, type TrackedNutrient } from "./model";
import type { NutrientRecord, Portion } from "@/types/nutrition";

export interface FamilyState {
  ready: boolean;
  /** False when IndexedDB could not be opened: data lives only until the tab closes, and the UI says so. */
  persistent: boolean;
  deviceId: string;
  members: Member[];
  entries: LogEntry[];
}

const DB = "rahasya-family";
const STORE = "kv";
const KEY = "state.v1";

export interface Backend {
  load(): Promise<Omit<FamilyState, "ready" | "persistent"> | null>;
  save(s: Omit<FamilyState, "ready" | "persistent">): Promise<void>;
  clear(): Promise<void>;
  persistent: boolean;
}

function idbBackend(): Backend | null {
  if (typeof indexedDB === "undefined") return null;
  const open = () =>
    new Promise<IDBDatabase>((res, rej) => {
      const r = indexedDB.open(DB, 1);
      r.onupgradeneeded = () => r.result.createObjectStore(STORE);
      r.onsuccess = () => res(r.result);
      r.onerror = () => rej(r.error);
    });
  const tx = async <T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>) => {
    const db = await open();
    try {
      return await new Promise<T>((res, rej) => {
        const t = db.transaction(STORE, mode);
        const req = fn(t.objectStore(STORE));
        // Resolve only once the transaction has committed, so a write is durable even if the page unloads next.
        t.oncomplete = () => res(req.result);
        t.onerror = t.onabort = () => rej(t.error ?? req.error);
      });
    } finally {
      db.close();
    }
  };
  return {
    persistent: true,
    load: () => tx("readonly", (s) => s.get(KEY)) as Promise<Omit<FamilyState, "ready" | "persistent"> | null>,
    save: async (v) => void (await tx("readwrite", (s) => s.put(v, KEY))),
    clear: async () => void (await tx("readwrite", (s) => s.delete(KEY))),
  };
}

export function memoryBackend(): Backend {
  let v: Omit<FamilyState, "ready" | "persistent"> | null = null;
  return { persistent: false, load: async () => v, save: async (x) => void (v = structuredClone(x)), clear: async () => void (v = null) };
}

// ---------------------------------------------------------------- the store
let backend: Backend | null = null;
let state: FamilyState = { ready: false, persistent: false, deviceId: "", members: [], entries: [] };
const listeners = new Set<() => void>();
let loading: Promise<void> | null = null;

const emit = () => listeners.forEach((l) => l());
const set = (next: FamilyState) => {
  state = next;
  emit();
};

/** Swap the backend (tests). */
export function _useBackend(b: Backend) {
  backend = b;
  loading = null;
  state = { ready: false, persistent: false, deviceId: "", members: [], entries: [] };
}

export function loadFamily(): Promise<void> {
  if (loading) return loading;
  loading = (async () => {
    if (!backend) backend = idbBackend() ?? memoryBackend();
    let saved: Awaited<ReturnType<Backend["load"]>> = null;
    try {
      saved = await backend.load();
    } catch {
      backend = memoryBackend(); // IndexedDB blocked: keep working, in memory only (shown in the UI)
    }
    set({
      ready: true,
      persistent: backend.persistent,
      deviceId: saved?.deviceId || newId(),
      members: Array.isArray(saved?.members) ? saved!.members : [],
      entries: Array.isArray(saved?.entries) ? saved!.entries : [],
    });
  })();
  return loading;
}

async function commit(next: Omit<FamilyState, "ready" | "persistent">) {
  const prev = state;
  set({ ...state, ...next });
  try {
    await backend!.save({ deviceId: next.deviceId, members: next.members, entries: next.entries });
  } catch (e) {
    set(prev); // roll back the optimistic update
    throw e;
  }
}

const now = () => new Date().toISOString();

export type MemberDraft = Pick<Member, "name" | "ageBand" | "sex" | "colour" | "diet" | "allergens" | "healthNotes" | "references" | "consentAt" | "isSelf" | "age" | "relationship" | "photo" | "otherAvoid">;

export async function addMember(d: MemberDraft): Promise<Member> {
  await loadFamily();
  const t = now();
  const m: Member = { ...d, id: newId(), updatedAt: t, deviceId: state.deviceId, deletedAt: null, fieldTimes: {} };
  await commit({ ...state, members: [...state.members, m] });
  return m;
}

export async function updateMember(id: string, patch: Partial<MemberDraft>) {
  await loadFamily();
  const t = now();
  const fieldTimes = Object.fromEntries(Object.keys(patch).map((k) => [k, t])) as Partial<Record<MemberField, string>>;
  await commit({
    ...state,
    members: state.members.map((m) => (m.id === id ? { ...m, ...patch, updatedAt: t, deviceId: state.deviceId, fieldTimes: { ...m.fieldTimes, ...fieldTimes } } : m)),
  });
}

/** Delete ONE member and only their data (tombstones, so a later sync can't restore them). */
export async function deleteMember(id: string) {
  await loadFamily();
  const t = now();
  const blank = { name: "", allergens: [], healthNotes: [], references: [] as PersonalReference[], age: null, relationship: null, photo: null, otherAvoid: [] };
  await commit({
    ...state,
    members: state.members.map((m) => (m.id === id ? { ...m, ...blank, deletedAt: t, updatedAt: t } : m)),
    entries: state.entries.map((e) => (e.memberId === id && !e.deletedAt ? { ...e, deletedAt: t, updatedAt: t, productLabel: "", records: [] } : e)),
  });
}

export async function setReference(memberId: string, ref: PersonalReference | { nutrientId: TrackedNutrient; remove: true }) {
  const m = state.members.find((x) => x.id === memberId);
  if (!m) return;
  const rest = m.references.filter((r) => r.nutrientId !== ref.nutrientId);
  await updateMember(memberId, { references: "remove" in ref ? rest : [...rest, ref] });
}

export interface LogInput {
  memberId: string;
  productLabel: string;
  productRef: string;
  sourceLabel: string;
  portion: Portion;
  records: NutrientRecord[];
  sample: boolean;
  day?: string;
  eatenAt?: string;
}

const minute = (iso: string | undefined) => (iso ?? "").slice(0, 16);

/** The same person, food, portion and minute is one meal, not two (double taps, back-and-resubmit). */
export function findDuplicate(input: LogInput): LogEntry | null {
  const at = input.eatenAt ?? now();
  const day = input.day ?? localDay(new Date(at));
  return (
    state.entries.find(
      (e) => !e.deletedAt && e.memberId === input.memberId && e.productRef === input.productRef && e.day === day && minute(e.eatenAt) === minute(at) && JSON.stringify(e.portion) === JSON.stringify(input.portion),
    ) ?? null
  );
}

/** The ONLY way something is logged: the user pressed "Add to today". Scanning and the cart never log. */
export async function addToToday(input: LogInput): Promise<LogEntry> {
  await loadFamily();
  const duplicate = findDuplicate(input);
  if (duplicate) return duplicate;
  const t = now();
  const e: LogEntry = {
    id: newId(),
    updatedAt: t,
    deviceId: state.deviceId,
    deletedAt: null,
    memberId: input.memberId,
    day: input.day ?? localDay(new Date(input.eatenAt ?? t)),
    eatenAt: input.eatenAt ?? t,
    productLabel: input.productLabel,
    productRef: input.productRef,
    sourceLabel: input.sourceLabel,
    portion: input.portion,
    amounts: amountsFor(input.records, input.portion),
    records: input.records,
    sample: input.sample,
  };
  await commit({ ...state, entries: [...state.entries, e] });
  return e;
}

/** Change an entry's portion: recomputed by the engine from the stored records. */
export async function updateEntryPortion(id: string, portion: Portion) {
  await loadFamily();
  const t = now();
  await commit({ ...state, entries: state.entries.map((e) => (e.id === id ? { ...e, portion, amounts: amountsFor(e.records, portion), updatedAt: t } : e)) });
}

export async function deleteEntry(id: string) {
  await loadFamily();
  const t = now();
  await commit({ ...state, entries: state.entries.map((e) => (e.id === id ? { ...e, deletedAt: t, updatedAt: t } : e)) });
}

/** Restore an entry deleted a moment ago (undo). */
export async function undoDeleteEntry(id: string) {
  await loadFamily();
  await commit({ ...state, entries: state.entries.map((e) => (e.id === id ? { ...e, deletedAt: null, updatedAt: now() } : e)) });
}

/** Everything on this device, as JSON the user can keep (live records only, tombstones left out). */
export function exportFamily(): string {
  return JSON.stringify(
    {
      exportedAt: now(),
      app: "RAHASYA",
      note: "Family data kept on this device. Reference values, not medical advice.",
      members: state.members.filter((m) => !m.deletedAt),
      // The product's raw records are left out of the export: they are not the user's data.
      entries: state.entries.filter((e) => !e.deletedAt).map((e) => Object.fromEntries(Object.entries(e).filter(([k]) => k !== "records"))),
    },
    null,
    2,
  );
}

export async function deleteAllFamily() {
  await loadFamily();
  await backend!.clear();
  set({ ...state, members: [], entries: [] });
}

const subscribe = (l: () => void) => {
  listeners.add(l);
  if (!state.ready) void loadFamily();
  return () => listeners.delete(l);
};
const SERVER: FamilyState = { ready: false, persistent: false, deviceId: "", members: [], entries: [] };
export function useFamily(): FamilyState {
  return useSyncExternalStore(subscribe, () => state, () => SERVER);
}
export const liveMembers = (s: FamilyState) => s.members.filter((m) => !m.deletedAt);
