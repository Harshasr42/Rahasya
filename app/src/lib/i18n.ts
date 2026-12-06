import en from "@/messages/en.json";
import kn from "@/messages/kn.json";

export type Lang = "en" | "kn";
type Tree = { [k: string]: string | string[] | Tree };

function lookup(tree: Tree, key: string): string | string[] | undefined {
  let node: unknown = tree;
  for (const part of key.split(".")) {
    if (node && typeof node === "object" && part in (node as Tree)) node = (node as Tree)[part];
    else return undefined;
  }
  return typeof node === "string" || Array.isArray(node) ? (node as string | string[]) : undefined;
}

/** The language chosen on this device (set by LanguageRoot before the app renders). Server renders are English. */
let current: Lang = "en";
export function setCurrentLang(l: Lang) {
  current = l;
}
export const currentLang = () => current;

/** Translate a key; Kannada falls back to English for untranslated strings (doc 02 §6). */
export function t(key: string, vars: Record<string, string | number> = {}, lang: Lang = current): string {
  const raw = (lang === "kn" ? lookup(kn as Tree, key) : undefined) ?? lookup(en as Tree, key);
  if (typeof raw !== "string") return key;
  return raw.replace(/\{(\w+)\}/g, (_, v: string) => (v in vars ? String(vars[v]) : `{${v}}`));
}

export function tList(key: string, lang: Lang = current): string[] {
  const raw = (lang === "kn" ? lookup(kn as Tree, key) : undefined) ?? lookup(en as Tree, key);
  return Array.isArray(raw) ? raw : [];
}
