// Build the static bundle that goes inside the Android app: node scripts/build-mobile.mjs [--release]
//
// The app is copied to .mobile-build/ WITHOUT the API routes, src/proxy.ts and every .env file, then built there as a
// static export. Only public values (NEXT_PUBLIC_*) reach the build; server secrets stay with the hosted backend.
// The original files are never modified. Output: mobile-web/ (Capacitor's webDir).
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, statSync, symlinkSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { join, relative, resolve, sep } from "node:path";
import { pathToFileURL } from "node:url";

export const PUBLIC_KEYS = ["NEXT_PUBLIC_API_BASE", "NEXT_PUBLIC_SUPABASE_URL", "NEXT_PUBLIC_SUPABASE_ANON_KEY", "NEXT_PUBLIC_TURNSTILE_SITE_KEY"];
// manifest.ts is the web install manifest: not used inside the app, and a static export cannot emit it as written.
// /admin is web only (cookie session against the hosted server): never inside the APK.
const LEFT_OUT = ["src/app/api", "src/app/admin", "src/app/share", "src/proxy.ts", "src/app/manifest.ts"];
const COPIED = ["src", "public", "package.json", "next.config.ts", "tsconfig.json", "next-env.d.ts", "postcss.config.mjs"];

const parse = (text) =>
  Object.fromEntries(
    text
      .split(/\r?\n/)
      .map((l) => /^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/.exec(l))
      .filter(Boolean)
      .map((m) => [m[1], m[2].replace(/^(["'])(.*)\1$/, "$2")]),
  );

/** Public values from .env.local and .env.mobile, overridden by the shell. Nothing else is ever returned. */
export function publicEnv(root, shell = process.env) {
  const all = {};
  for (const file of [".env.local", ".env.mobile"]) if (existsSync(join(root, file))) Object.assign(all, parse(readFileSync(join(root, file), "utf8")));
  return Object.fromEntries(PUBLIC_KEYS.map((k) => [k, shell[k] ?? all[k]]).filter(([, v]) => v));
}

/** A release must talk to a real HTTPS backend: never http, localhost or a private address. */
export function checkApiBase(base, release) {
  if (!base) return release ? "NEXT_PUBLIC_API_BASE is required for a release build." : null;
  let url;
  try {
    url = new URL(base);
  } catch {
    return "NEXT_PUBLIC_API_BASE is not a URL.";
  }
  if (url.protocol !== "https:") return "NEXT_PUBLIC_API_BASE must use https.";
  if (/^(localhost|127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|\[?::1)/.test(url.hostname)) return "NEXT_PUBLIC_API_BASE must be a public host, not a development machine.";
  return null;
}

/** Values of every non-public variable in .env.local that appear in the built files. Must be empty. */
export function leakedSecrets(root, dir) {
  if (!existsSync(join(root, ".env.local"))) return [];
  const secrets = Object.entries(parse(readFileSync(join(root, ".env.local"), "utf8"))).filter(([k, v]) => !k.startsWith("NEXT_PUBLIC_") && /KEY|SECRET|TOKEN|PASSWORD/.test(k) && v.length >= 12);
  const files = (d) => readdirSync(d).flatMap((n) => (statSync(join(d, n)).isDirectory() ? files(join(d, n)) : [join(d, n)]));
  const found = new Set();
  for (const f of files(dir)) {
    const body = readFileSync(f);
    for (const [name, value] of secrets) if (body.includes(value)) found.add(name);
  }
  return [...found];
}

function main() {
  const root = resolve(import.meta.dirname, "..");
  const release = process.argv.includes("--release");
  const env = publicEnv(root);
  const problem = checkApiBase(env.NEXT_PUBLIC_API_BASE, release);
  if (problem) throw new Error(problem);
  if (!env.NEXT_PUBLIC_API_BASE) console.warn("! No NEXT_PUBLIC_API_BASE: this build has no backend. Only on-device features will work.");

  const work = join(root, ".mobile-build");
  const out = join(root, "mobile-web");
  // Remove the node_modules link by itself first, so deleting the folder can never follow it.
  if (existsSync(join(work, "node_modules"))) rmSync(join(work, "node_modules"), { recursive: false, force: true });
  rmSync(work, { recursive: true, force: true });
  rmSync(out, { recursive: true, force: true });
  mkdirSync(work);
  const keep = (src) => !LEFT_OUT.includes(relative(root, src).split(sep).join("/")) && !/(^|[\\/])\.env/.test(src) && !/\.test\.tsx?$/.test(src);
  for (const name of COPIED) if (existsSync(join(root, name))) cpSync(join(root, name), join(work, name), { recursive: true, filter: keep });
  symlinkSync(join(root, "node_modules"), join(work, "node_modules"), "junction");

  // A clean environment: whatever server secrets this shell holds do not reach the build.
  const clean = Object.fromEntries(Object.entries(process.env).filter(([k]) => !/SUPABASE|GEMINI|ANTHROPIC|TURNSTILE|SARVAM|WHATSAPP|OFF_|ADMIN|^NEXT_PUBLIC_/.test(k)));
  const r = spawnSync(process.execPath, [join(root, "node_modules/next/dist/bin/next"), "build"], {
    cwd: work,
    stdio: "inherit",
    env: { ...clean, ...env, MOBILE_BUILD: "1", NEXT_TELEMETRY_DISABLED: "1" },
  });
  if (r.status !== 0) throw new Error("The mobile build failed.");
  cpSync(join(work, "out"), out, { recursive: true });
  rmSync(join(out, "sw.js"), { force: true }); // the app bundle is already on the device

  const leaked = leakedSecrets(root, out);
  if (leaked.length) {
    rmSync(out, { recursive: true, force: true });
    throw new Error(`Server secrets found in the bundle (${leaked.join(", ")}). Bundle deleted.`);
  }
  console.log(`Mobile bundle in ${out} (backend: ${env.NEXT_PUBLIC_API_BASE ?? "none"}). Secret scan: clean.`);
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) main();
