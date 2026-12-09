// One-off: copy the Stitch export's own English / Kannada dictionaries (`var dict = { en: {...}, kn: {...} }` in each
// screen's script) into src/messages/{en,kn}.json under "stitch.<screen>". The export is read, never written.
// Only the object literal is evaluated, in an empty VM context. Re-running overwrites only the "stitch" subtree.
// Usage: node scripts/stitch-i18n.mjs "<path to stitch_rahasya_family_nutrition_assistant>"
import { readFileSync, writeFileSync, readdirSync, existsSync } from "node:fs";
import { join, resolve } from "node:path";
import vm from "node:vm";

const src = process.argv[2];
if (!src || !existsSync(src)) {
  console.error("Usage: node scripts/stitch-i18n.mjs <stitch export folder>");
  process.exit(1);
}

/** The balanced {...} literal that starts at `from`. */
function literalAt(text, from) {
  let depth = 0;
  let quote = null;
  for (let i = from; i < text.length; i++) {
    const c = text[i];
    if (quote) {
      if (c === "\\") i++;
      else if (c === quote) quote = null;
      continue;
    }
    if (c === '"' || c === "'" || c === "`") quote = c;
    else if (c === "{") depth++;
    else if (c === "}" && --depth === 0) return text.slice(from, i + 1);
  }
  throw new Error("unbalanced literal");
}

const camel = (s) => s.replace(/_(\w)/g, (_, c) => c.toUpperCase());
const messages = resolve(import.meta.dirname, "../src/messages");
const en = JSON.parse(readFileSync(join(messages, "en.json"), "utf8"));
const kn = JSON.parse(readFileSync(join(messages, "kn.json"), "utf8"));
en.stitch = {};
kn.stitch = {};

for (const screen of readdirSync(src)) {
  const file = join(src, screen, "code.html");
  if (!existsSync(file)) continue;
  const html = readFileSync(file, "utf8");
  const at = html.search(/var dict\s*=\s*\{/);
  if (at < 0) {
    console.warn(`${screen}: no dict`);
    continue;
  }
  const dict = vm.runInNewContext(`(${literalAt(html, html.indexOf("{", at))})`, Object.create(null), { timeout: 1000 });
  const key = camel(screen);
  en.stitch[key] = dict.en;
  kn.stitch[key] = dict.kn;
  const missing = Object.keys(dict.en).filter((k) => !(k in dict.kn));
  console.log(`${key}: ${Object.keys(dict.en).length} en, ${Object.keys(dict.kn).length} kn${missing.length ? `, missing kn: ${missing.join(",")}` : ""}`);
}

writeFileSync(join(messages, "en.json"), JSON.stringify(en, null, 2) + "\n");
writeFileSync(join(messages, "kn.json"), JSON.stringify(kn, null, 2) + "\n");
