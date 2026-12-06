"use client";
// Language for the whole app (English / ಕನ್ನಡ), kept on this device. The first client render matches the server
// (English), then the tree re-mounts in the chosen language — no hydration mismatch. Numbers and units never change.
import { useEffect, useSyncExternalStore, type ReactNode } from "react";
import { setCurrentLang, type Lang } from "@/lib/i18n";

const KEY = "rahasya.lang";
const listeners = new Set<() => void>();
function read(): Lang {
  try {
    return localStorage.getItem(KEY) === "kn" ? "kn" : "en";
  } catch {
    return "en";
  }
}
export function setLanguage(l: Lang) {
  try {
    localStorage.setItem(KEY, l);
  } catch {
    /* storage unavailable: this tab only */
  }
  listeners.forEach((f) => f());
}
const subscribe = (f: () => void) => {
  listeners.add(f);
  return () => listeners.delete(f);
};
export function useLanguage(): Lang {
  return useSyncExternalStore(subscribe, read, () => "en");
}

export function LanguageRoot({ children }: { children: ReactNode }) {
  const lang = useLanguage();
  setCurrentLang(lang); // module-level, read by t(); set before children render
  useEffect(() => {
    document.documentElement.lang = lang;
  }, [lang]);
  return (
    <div key={lang} className="flex flex-1 flex-col">
      {children}
    </div>
  );
}
