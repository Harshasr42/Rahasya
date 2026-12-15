// English / Kannada parity for what Phase 2 screens show: matching keys, no empty or "undefined" text, matching
// placeholders, no duplicate JSON blocks. Screens outside Phase 2 are still partly English in Kannada (fallback);
// that gap is counted here and may only shrink.
import { describe, expect, it } from "vitest";
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import en from "./en.json";
import kn from "./kn.json";

function flat(o: unknown, p = "", out: Record<string, string> = {}) {
  for (const [k, v] of Object.entries(o as Record<string, unknown>)) {
    if (v && typeof v === "object") flat(v, `${p}${k}.`, out);
    else out[p + k] = String(v);
  }
  return out;
}
const E = flat(en);
const K = flat(kn);
/** Keys the Phase 2 screens use (literal keys, plus every key under a `t(\`ns.${x}\`)` prefix). */
function phase2Keys(): string[] {
  const src = join(__dirname, "..");
  const files = ["app/page.tsx", "components/ui.tsx", "components/stitchKit.tsx", "components/LensRowView.tsx", "components/LabelVerification.tsx", "lib/labels.ts", ...["scan", "product", "search"].flatMap((d) => readdirSync(join(src, "app", d)).map((f) => `app/${d}/${f}`))];
  const used = new Set<string>(Object.keys(E).filter((k) => /^(stitch\.(homeDashboard|scanFood|reviewNutritionLabel|reviewNutritionDetails|calculatePortion)|stitchx|basis|nutrient)\./.test(k)));
  for (const f of files) {
    const code = readFileSync(join(src, f), "utf8");
    for (const [, key] of code.matchAll(/["`]([a-zA-Z_]+(?:\.\w+)+)["`]/g)) if (key in E) used.add(key);
    for (const [, prefix] of code.matchAll(/bt\(`([\w.]+\.)\$\{/g)) if (!prefix.startsWith("stitch.")) Object.keys(E).filter((k) => k.startsWith(prefix)).forEach((k) => used.add(k));
  }
  return [...used];
}
/** Deliberately blank in both languages (a verification reason with nothing to add). */
const BLANK = /^verify\.reason\./;
/** English keys with no Kannada yet (screens outside Phase 2), as of Phase 2. Lower it as they are translated. */
// 42 = the English-only `bshare.*` strings (basket share, Phase 4). Kannada is parked; translate them, then set this back to 0.
const UNTRANSLATED = 42;
const holes = (s: string) => [...new Set(s.match(/\{\w+\}/g) ?? [])].sort();

describe("message parity", () => {
  it("every key a Phase 2 screen uses exists in Kannada", () => {
    expect(phase2Keys().filter((k) => !(k in K))).toEqual([]);
  });
  it("Kannada has no key English lacks, and the untranslated rest does not grow", () => {
    expect(Object.keys(K).filter((k) => !(k in E) && !k.startsWith("_meta."))).toEqual([]);
    expect(Object.keys(E).filter((k) => !(k in K)).length).toBeLessThanOrEqual(UNTRANSLATED);
  });
  it("no string is empty or the text of a missing value", () => {
    for (const [lang, m] of [["en", E], ["kn", K]] as const)
      expect(Object.entries(m).filter(([k, v]) => (!v.trim() && !BLANK.test(k)) || /bundefinedb|\[object /.test(v)).map(([k]) => `${lang}:${k}`)).toEqual([]);
  });
  it("placeholders match, so dynamic labels and units render in both", () => {
    expect(Object.keys(E).filter((k) => k in K && holes(E[k]).join() !== holes(K[k]).join())).toEqual([]);
  });
  it("no JSON block is declared twice (the later one silently wins)", () => {
    for (const lang of ["en", "kn"]) {
      const top = [...readFileSync(join(__dirname, `${lang}.json`), "utf8").matchAll(/^ {2}"(\w+)":/gm)].map((x) => x[1]);
      expect(top.filter((k, i) => top.indexOf(k) !== i)).toEqual([]);
    }
  });
  it("every personal-target field on the family form has help text (en + kn)", () => {
    const src = readFileSync(join(__dirname, "..", "app/family/add/AddMember.tsx"), "utf8");
    const ids = [...src.slice(src.indexOf("const TARGETS"), src.indexOf("];", src.indexOf("const TARGETS"))).matchAll(/id: "(\w+)"/g)].map((m) => m[1]);
    expect(ids.length).toBeGreaterThan(0);
    for (const id of ids) {
      expect(E[`fam.help.${id}`], `en fam.help.${id}`).toBeTruthy();
      expect(K[`fam.help.${id}`], `kn fam.help.${id}`).toBeTruthy();
    }
  });
});
