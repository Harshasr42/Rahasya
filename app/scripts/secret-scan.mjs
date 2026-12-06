// Secret scan: no server-only value from .env.local may appear in the client bundle (.next/static).
// Prints only variable names, never values. Usage: node scripts/secret-scan.mjs
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";

const SERVER_ONLY = ["SUPABASE_SERVICE_ROLE_KEY", "ANTHROPIC_API_KEY", "GEMINI_API_KEY", "TURNSTILE_SECRET_KEY", "SARVAM_API_KEY", "OFF_CONTACT_EMAIL"];
const env = Object.fromEntries(
  readFileSync(".env.local", "utf8")
    .split(/\r?\n/)
    .map((l) => l.match(/^([A-Z0-9_]+)=(.*)$/))
    .filter(Boolean)
    .map((m) => [m[1], m[2].trim().replace(/^["']|["']$/g, "")]),
);
const files = [];
const walk = (d) => readdirSync(d).forEach((f) => (statSync(join(d, f)).isDirectory() ? walk(join(d, f)) : files.push(join(d, f))));
walk(".next/static");
let leaks = 0;
for (const name of SERVER_ONLY) {
  const v = env[name];
  if (!v || v.length < 8) continue;
  const hit = files.filter((f) => readFileSync(f).includes(v));
  if (hit.length) {
    leaks++;
    console.log(`LEAK ${name} in ${hit.length} file(s)`);
  }
}
const patterns = [/sk-ant-[A-Za-z0-9_-]{10,}/, /AIza[0-9A-Za-z_-]{30,}/, /eyJ[A-Za-z0-9_-]{10,}\.eyJ[A-Za-z0-9_-]*?InNlcnZpY2Vfcm9sZSI/];
for (const f of files)
  for (const p of patterns)
    if (p.test(readFileSync(f, "utf8"))) {
      leaks++;
      console.log(`PATTERN ${p.source.slice(0, 12)}… in ${f}`);
    }
console.log(leaks ? `secret scan FAILED (${leaks})` : `secret scan OK: ${files.length} files, ${SERVER_ONLY.filter((n) => env[n]).length} server-only values checked`);
process.exit(leaks ? 1 : 0);
