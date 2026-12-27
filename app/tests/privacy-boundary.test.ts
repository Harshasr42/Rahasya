// Family and health data never go to AI, the server, logs or the service worker (FINAL-BUILD-PLAN §5, Phase C).
// Static checks over the source tree.
import { describe, expect, it } from "vitest";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";

const ROOT = join(__dirname, "..", "src");
const files: string[] = [];
function walk(d: string) {
  for (const f of readdirSync(d)) {
    const p = join(d, f);
    if (statSync(p).isDirectory()) walk(p);
    else if (f.endsWith(".ts") || f.endsWith(".tsx")) files.push(p);
  }
}
walk(ROOT);
const rel = (f: string) => relative(ROOT, f).split("\\").join("/");
const src = (f: string) => readFileSync(f, "utf8");
const has = (text: string, needles: string[]) => needles.some((n) => text.includes(n));

const FAMILY_IMPORTS = ["@/family/", "WhoIsThisFor", "FamilyParts", "BasketFamily"];
const SERVER_OR_AI = ["app/api/", "lib/server", "lib/claude", "lib/gemini", "lib/extractor", "lib/extractPrompt", "lib/off/"];
const FAMILY_CODE = ["family/", "components/BasketFamily", "components/BasketView", "components/FamilyParts", "components/WhoIsThisFor", "app/family/", "app/more/privacy/"];

describe("privacy boundary — family & health data stay on the device", () => {
  it("no server route or AI module imports family code", () => {
    const bad = files.filter((f) => SERVER_OR_AI.some((p) => rel(f).startsWith(p)) && has(src(f), FAMILY_IMPORTS)).map(rel);
    expect(bad).toEqual([]);
  });
  it("family code never logs (console.*) and never calls the network (fetch / api)", () => {
    const fam = files.filter((f) => FAMILY_CODE.some((p) => rel(f).startsWith(p)) && !f.endsWith(".test.ts"));
    expect(fam.length).toBeGreaterThan(5);
    const bad = fam.filter((f) => has(src(f), ["console.", "fetch(", "api<", 'from "@/lib/browser"'])).map(rel);
    expect(bad).toEqual([]);
  });
  it("the basket lookup, the QR code and the WhatsApp text never see family code", () => {
    for (const f of ["lib/useBasketLookup.ts", "retail/basketCode.ts", "retail/basketItems.ts", "share/basketMessage.ts", "app/basket/BasketScreen.tsx", "app/share/[token]/ShareBasket.tsx"]) expect(has(src(join(ROOT, f)), FAMILY_IMPORTS), f).toBe(false);
  });
  it("no service worker touches family data", () => {
    const sw = files.filter((f) => has(src(f), ["serviceWorker", "caches.open"]));
    for (const f of sw) expect(has(src(f), ["rahasya-family", "indexedDB", "@/family/"])).toBe(false);
  });
  it("the family store uses IndexedDB only (never localStorage / sessionStorage)", () => {
    expect(has(src(join(ROOT, "family", "store.ts")), ["localStorage", "sessionStorage"])).toBe(false);
  });
});

describe("service worker (public/sw.js) caches only the app shell and static files", () => {
  const sw = readFileSync(join(__dirname, "..", "public", "sw.js"), "utf8");
  it("skips /api, non-GET, cross-origin and RSC requests", () => {
    expect(sw).toContain('!url.pathname.startsWith("/api/")');
    expect(sw).toContain('req.method === "GET"');
    expect(sw).toContain("url.origin === self.location.origin");
  });
  it("never touches family / health storage", () => {
    expect(has(sw, ["rahasya-family", "rahasya-saved", "indexedDB", "localStorage", "sessionStorage", "@/family/"])).toBe(false);
  });
});

describe("S1 — customer phone numbers never persist", () => {
  const retail = files.filter((f) => /(^|\/)(retail\/|app\/retail\/)/.test(rel(f)) && !f.endsWith(".test.ts"));
  it("retail code never logs, and never sends or stores the phone", () => {
    expect(retail.length).toBeGreaterThan(3);
    for (const f of retail) {
      const s = src(f);
      expect(s, rel(f)).not.toContain("console.");
      // the phone state may only reach the wa.me link the customer opens themselves
      for (const line of s.split("\n").filter((l) => /phone|e164/i.test(l))) expect(line, `${rel(f)}: ${line}`).not.toMatch(/localStorage|sessionStorage|indexedDB|fetch\(|api<|setItem/);
    }
  });
  it("the AI and card routes receive bill facts only", () => {
    for (const r of ["app/api/ai/bill-summary/route.ts", "app/api/bill-card/route.tsx"]) expect(src(join(ROOT, r))).not.toMatch(/phone|e164|wa\.me/i);
  });
});

describe("service worker script", () => {
  it("parses (a syntax error would silently disable offline support)", () => {
    expect(() => new Function(readFileSync(join(__dirname, "..", "public", "sw.js"), "utf8"))).not.toThrow();
  });
});
