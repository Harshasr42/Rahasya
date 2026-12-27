// Module hooks so plain Node (≥ 22.18, built-in type stripping) can run the app's own TypeScript for the T5 eval:
// "@/x" → src/x.ts, extensionless relative imports → .ts, and the react-server condition so "server-only" loads.
// Used only by scripts/eval-extract.mjs and scripts/off-import-india.mjs; never by the app.
import { existsSync } from "node:fs";

const SRC = new URL("../src/", import.meta.url);

export async function resolve(specifier, context, next) {
  const conditions = [...new Set([...(context.conditions ?? []), "react-server"])];
  let spec = specifier.startsWith("@/") ? new URL(specifier.slice(2), SRC).href : specifier;
  const local = spec.startsWith("file:") || (spec.startsWith(".") && !String(context.parentURL).includes("/node_modules/"));
  if (local && !/\.(m?js|ts|json)$/.test(spec)) {
    const base = new URL(spec, context.parentURL).href;
    const hit = [".ts", ".tsx", "/index.ts"].map((ext) => base + ext).find((u) => existsSync(new URL(u)));
    if (hit) spec = hit;
  }
  const resolved = await next(spec, { ...context, conditions });
  return resolved.url.startsWith(SRC.href) && resolved.url.endsWith(".ts") ? { ...resolved, format: "module-typescript" } : resolved;
}
