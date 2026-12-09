// Is the environment ready for the hosted backend? node scripts/check-deploy.mjs [env-file]
// Reads the file (or the current environment), prints each NAME as ok / missing / wrong, and NEVER prints a value.
// Exit code 1 when something is missing or wrong.
import { existsSync, readFileSync } from "node:fs";

const parse = (text) => Object.fromEntries(text.split(/\r?\n/).map((l) => /^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/.exec(l)).filter(Boolean).map((m) => [m[1], m[2].replace(/^(["'])(.*)\1$/, "$2")]));
const https = (v) => /^https:\/\/[^/]+/.test(v ?? "") && !/\/\/(localhost|127\.|192\.168\.|10\.)/.test(v);

export function checkDeploy(env) {
  const need = (name, test = (v) => !!v, why = "") => ({ name, ok: test(env[name]), why });
  const either = (a, b, why) => ({ name: `${a} or ${b}`, ok: !!env[a] || !!env[b], why });
  return [
    need("NEXT_PUBLIC_SUPABASE_URL", https, "must be your project's https address"),
    need("NEXT_PUBLIC_SUPABASE_ANON_KEY"),
    need("SUPABASE_SERVICE_ROLE_KEY", undefined, "server only: never a NEXT_PUBLIC_ name"),
    need("NEXT_PUBLIC_TURNSTILE_SITE_KEY"),
    need("TURNSTILE_SECRET_KEY"),
    either("GEMINI_API_KEY", "ANTHROPIC_API_KEY", "label reading needs one AI provider"),
    need("OFF_CONTACT_EMAIL", undefined, "Open Food Facts requires a contact address"),
    need("OFF_BASE_URL", (v) => v === "https://world.openfoodfacts.org", "set to https://world.openfoodfacts.org (the default is staging)"),
    need("NEXT_PUBLIC_ALLOW_FIXTURES", (v) => !v, "sample mode must be OFF in production: remove it"),
    ...Object.keys(env).filter((k) => k.startsWith("NEXT_PUBLIC_") && /SERVICE|SECRET/.test(k)).map((k) => ({ name: k, ok: false, why: "a secret must not use a NEXT_PUBLIC_ name" })),
  ];
}

if (process.argv[1]?.endsWith("check-deploy.mjs")) {
  const file = process.argv[2];
  if (file && !existsSync(file)) throw new Error(`No such file: ${file}`);
  const rows = checkDeploy(file ? parse(readFileSync(file, "utf8")) : process.env);
  for (const r of rows) console.log(`${r.ok ? "ok     " : "PROBLEM"} ${r.name}${r.ok || !r.why ? "" : ` — ${r.why}`}`);
  process.exit(rows.every((r) => r.ok) ? 0 : 1);
}
