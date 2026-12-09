"use client";
// Android only: wires the back button to lib/nativeBack.
import { useEffect } from "react";
import { isNativeApp } from "@/lib/saveFile";
import { onNativeBack } from "@/lib/nativeBack";

export function NativeShell() {
  useEffect(() => {
    if (!isNativeApp()) return;
    let remove: (() => void) | null = null;
    void import("@capacitor/app").then(async ({ App }) => {
      const handle = await App.addListener("backButton", ({ canGoBack }) => onNativeBack(canGoBack, () => void App.minimizeApp()));
      remove = () => void handle.remove();
    });
    return () => remove?.();
  }, []);
  return null;
}
