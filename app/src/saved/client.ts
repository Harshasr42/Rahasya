"use client";
// Saved alternatives, from the server only (/api/saved). There is no local copy: if the server cannot save, the
// screen says so. Anonymous sign-in belongs to this browser; it does not sync to another device.
import { useCallback, useEffect, useState } from "react";
import { api, ApiError, hasSession, liveConfigured } from "@/lib/browser";
import { MAX_SNAPSHOT_BYTES, sameRow, snapshotBytes, type Feedback, type SavedItem, type Snapshot } from "./snapshot";

export type SavedStatus = "loading" | "unavailable" | "signed_out" | "not_ready" | "error" | "ready";
export type Outcome = "ok" | "signed_out" | "not_ready" | "error" | "unavailable" | "too_large";

const codeOf = (e: unknown): "signed_out" | "not_ready" | "error" =>
  e instanceof ApiError && e.status === 401 ? "signed_out" : e instanceof ApiError && e.code === "not_ready" ? "not_ready" : "error";

export function useSaved(enabled = true) {
  const [status, setStatus] = useState<SavedStatus>("loading");
  const [items, setItems] = useState<SavedItem[]>([]);

  const reload = useCallback(async () => {
    if (!liveConfigured()) return setStatus("unavailable");
    try {
      if (!(await hasSession())) return setStatus("signed_out");
      const r = await api<{ items: SavedItem[] }>("/api/saved");
      setItems(r.items);
      setStatus("ready");
    } catch (e) {
      setStatus(codeOf(e));
    }
  }, []);

  useEffect(() => {
    if (!enabled) return;
    const id = setTimeout(() => void reload(), 0);
    return () => clearTimeout(id);
  }, [enabled, reload]);

  const send = useCallback(
    async (method: "POST" | "PATCH" | "DELETE", body: object): Promise<Outcome> => {
      if (!liveConfigured()) return "unavailable";
      // Checked before sending: the database refuses anything larger.
      if ("snapshot" in body && snapshotBytes(body.snapshot) > MAX_SNAPSHOT_BYTES) return "too_large";
      try {
        await api("/api/saved", { method, body: JSON.stringify(body) });
        await reload();
        return "ok";
      } catch (e) {
        return e instanceof ApiError && e.code === "snapshot_too_large" ? "too_large" : codeOf(e);
      }
    },
    [reload],
  );

  return {
    status,
    items,
    reload,
    find: (s: Snapshot) => items.find((i) => sameRow(i.snapshot, s)) ?? null,
    save: (snapshot: Snapshot) => send("POST", { snapshot, saved: true }),
    unsave: (id: string) => send("DELETE", { id }),
    /** Pressing the chosen answer again takes it back. */
    feedback: (snapshot: Snapshot, value: Feedback) => {
      const row = items.find((i) => sameRow(i.snapshot, snapshot));
      return row && row.feedback === value ? send("PATCH", { id: row.id, feedback: null }) : send("POST", { snapshot, saved: false, feedback: value });
    },
  };
}
