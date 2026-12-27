"use client";
// Export and delete across both places data lives: this device, and (for a signed-in browser) the server.
// Each part reports for itself, so a failure is never presented as success.
import { api, hasSession, liveConfigured } from "@/lib/browser";
import { exportFamily, deleteAllFamily, loadFamily } from "@/family/store";
import { writeRecents } from "@/lib/recents";
import { clearSnapshots } from "@/lib/snapshots";
import { SHARE_KEY } from "@/lib/sharePref";
import { clearSharedFiles } from "@/lib/saveFile";

export type ServerState = "included" | "none" | "failed";

const signedIn = async () => liveConfigured() && (await hasSession());

const stored = (key: string): unknown => {
  try {
    return JSON.parse(localStorage.getItem(key) ?? "null");
  } catch {
    return null;
  }
};

export async function exportAll(): Promise<{ json: string; server: ServerState }> {
  await loadFamily();
  let server: unknown = null;
  let state: ServerState = "none";
  try {
    if (await signedIn()) {
      server = await api("/api/privacy");
      state = "included";
    }
  } catch {
    state = "failed";
  }
  const device = { family: JSON.parse(exportFamily()) as unknown, recentProducts: stored("rahasya.recents.v1"), namesYouGaveProducts: stored("rahasya.userNames.v1") };
  return { json: JSON.stringify({ exportedAt: new Date().toISOString(), app: "RAHASYA", device, server: server ?? state }, null, 2), server: state };
}

/** Every key this app writes, except the language and sharing choices: deleting data must not switch sharing back on. */
function clearBrowserStorage(): boolean {
  try {
    for (const store of [localStorage, sessionStorage])
      for (const key of Object.keys(store)) if (key.startsWith("rahasya.") && key !== "rahasya.lang" && key !== SHARE_KEY) store.removeItem(key);
    return true;
  } catch {
    return false;
  }
}

/** Server first: if it fails, the device copy is still deleted, and the caller is told the server part did not. */
export async function deleteEverything(): Promise<{ device: boolean; server: ServerState }> {
  let server: ServerState = "none";
  try {
    if (await signedIn()) {
      const r = await api<{ failed: string[] }>("/api/privacy", { method: "DELETE" });
      server = r.failed.length ? "failed" : "included";
    }
  } catch {
    server = "failed";
  }
  let device = true;
  try {
    await deleteAllFamily();
  } catch {
    device = false;
  }
  writeRecents([]);
  device = (await clearSnapshots()) && device;
  device = clearBrowserStorage() && device;
  device = (await clearSharedFiles()) && device;
  return { device, server };
}
