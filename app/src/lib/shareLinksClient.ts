"use client";
// Links this device made (so their owner can turn them off from Saved). The token is the owner's own secret and is
// kept only on this device; the server stores its hash. No customer or family data.
import { publicOrigin } from "./apiUrl";
import { useSyncExternalStore } from "react";
import { api } from "./browser";

export interface MyLink {
  path: string;
  expiresAt: string;
  label: string;
}
const KEY = "rahasya.links.v1";
const RE = /^\/api\/share\/[A-Za-z0-9_-]{43}$/;
let cache: MyLink[] | null = null;
const ls = new Set<() => void>();
function read(): MyLink[] {
  if (cache) return cache;
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? "[]") as MyLink[];
    cache = Array.isArray(raw) ? raw.filter((l) => l && typeof l.path === "string" && RE.test(l.path) && typeof l.expiresAt === "string").slice(0, 50) : [];
  } catch {
    cache = [];
  }
  return cache;
}
function write(next: MyLink[]) {
  cache = next;
  ls.forEach((l) => l());
  try {
    localStorage.setItem(KEY, JSON.stringify(next));
  } catch {
    /* this session only */
  }
}
const EMPTY: MyLink[] = [];
export const useMyLinks = () =>
  useSyncExternalStore(
    (l) => (ls.add(l), () => ls.delete(l)),
    read,
    () => EMPTY,
  );

export type LinkResult = { ok: true; url: string } | { ok: false; reason: "not_enabled" | "sign_in" | "failed" };
export async function makeLink(card: unknown, label: string): Promise<LinkResult> {
  try {
    const r = await api<{ path: string; expiresAt: string }>("/api/share", { method: "POST", body: JSON.stringify({ card }) });
    write([{ path: r.path, expiresAt: r.expiresAt, label: label.slice(0, 60) }, ...read()]);
    return { ok: true, url: new URL(r.path, publicOrigin()).toString() };
  } catch (e) {
    const s = (e as { status?: number; code?: string }).status;
    const code = (e as { code?: string }).code;
    return { ok: false, reason: s === 401 ? "sign_in" : s === 503 && code === "not_enabled" ? "not_enabled" : "failed" };
  }
}
export async function revokeLink(path: string): Promise<boolean> {
  try {
    await api("/api/share/revoke", { method: "POST", body: JSON.stringify({ token: path.split("/").pop() }) });
  } catch (e) {
    if ((e as { status?: number }).status !== 404) return false; // 404 = already off / expired: forget it too
  }
  write(read().filter((l) => l.path !== path));
  return true;
}
