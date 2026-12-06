// TC-COPY-01 (doc 07 §8, doc 02 §9): banned words in messages and components.
import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";

const ROOT = path.resolve(__dirname);
function files(dir: string, out: string[] = []): string[] {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) files(p, out);
    else if (/\.(json|tsx)$/.test(e.name) && !e.name.endsWith(".test.ts")) out.push(p);
  }
  return out;
}

// Spec-mandated sentences that contain a watched word in a permitted, negated sense.
const ALLOWED = [
  "No record does not mean a product is safe.",
  "Not a safety guarantee",
];

const BANNED: [string, RegExp][] = [
  ["unqualified 'Verified'", /(^|[^\w-])Verified\b/],
  ["'AI-verified' / 'FSSAI-verified'", /\b(AI|FSSAI)-verified\b/i],
  ["'safe'/'unsafe'", /\b(un)?safe\b/i],
  ["'submitted'", /\bsubmitted\b/i],
  ["'resolved'", /\bresolved\b/i],
  ["confidence %", /confidence\s*\d|\d+\s*%\s*confiden/i],
  ["'Package-label checked'", /Package-label checked/i],
  ["'You ate'", /\byou ate\b/i],
  ["health score", /health score/i],
  ["'Label Padho' (old name)", /Label Padho/i],
];

describe("TC-COPY-01 banned words", () => {
  const list = [...files(path.join(ROOT, "messages")), ...files(path.join(ROOT, "app")), ...files(path.join(ROOT, "components"))];
  it("scans at least the English messages", () => {
    expect(list.some((f) => f.endsWith("en.json"))).toBe(true);
  });
  for (const f of list) {
    it(path.relative(ROOT, f), () => {
      let text = fs.readFileSync(f, "utf8");
      for (const a of ALLOWED) text = text.split(a).join("");
      for (const [name, re] of BANNED) expect(re.test(text), `${name} in ${f}`).toBe(false);
    });
  }
});

// Phase 1 + 2: every entry-flow and discovery/identity key exists in Kannada, with the same {placeholders}.
describe("Phase 1 key parity (en ↔ kn)", () => {
  type Tree = { [k: string]: string | Tree };
  const load = (n: string): Tree => JSON.parse(fs.readFileSync(path.join(ROOT, "messages", n), "utf8"));
  const flat = (o: Tree, p = ""): [string, string][] =>
    Object.entries(o).flatMap(([k, v]) => (typeof v === "string" ? [[p + k, v] as [string, string]] : flat(v, `${p}${k}.`)));
  const kn = new Map(flat(load("kn.json")));
  const scope = flat(load("en.json")).filter(([k]) => /^(barcode|scan|search|recovery|lookup|identity|manualId)\./.test(k));
  const holes = (s: string) => (s.match(/\{\w+\}/g) ?? []).sort().join();
  it("has no missing keys", () => {
    expect(scope.filter(([k]) => !kn.has(k)).map(([k]) => k)).toEqual([]);
  });
  it("keeps the same placeholders", () => {
    expect(scope.filter(([k, v]) => kn.has(k) && holes(kn.get(k)!) !== holes(v)).map(([k]) => k)).toEqual([]);
  });
});
