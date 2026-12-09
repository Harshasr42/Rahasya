"use client";
// Registers public/sw.js in production builds only (it caches the app shell and static files; see that file).
import { useEffect } from "react";
import { isNativeApp } from "@/lib/saveFile";

export function ServiceWorker() {
  useEffect(() => {
    if (process.env.NODE_ENV !== "production" || isNativeApp() || !("serviceWorker" in navigator)) return;
    navigator.serviceWorker
      .register("/sw.js", { scope: "/" })
      .then(() => navigator.serviceWorker.ready)
      .then((reg) => {
        const urls = performance.getEntriesByType("resource").map((r) => r.name);
        reg.active?.postMessage({ type: "cache-static", urls });
      })
      .catch(() => undefined); // offline support is a bonus: the app works without it
  }, []);
  return null;
}
