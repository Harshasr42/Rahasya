// The comparison / validation engines are pure and device-safe: no network, no storage, no family or AI code, so health
// data can never reach them or leave through them. (Family Lens stays device-only: tests/privacy-boundary.test.ts.)
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const FILES = ["identity", "fieldValidation", "comparability", "compareConfig", "multiNutrient", "recommendation"].map((f) => `src/nutrition/${f}.ts`);

describe("engine boundary", () => {
  for (const f of FILES) {
    it(`${f} has no network, storage, family or AI imports`, () => {
      const src = readFileSync(f, "utf8");
      expect(src).not.toMatch(/\bfetch\s*\(|localStorage|sessionStorage|indexedDB|console\./);
      expect(src).not.toMatch(/from\s+["'][^"']*(family|gemini|claude|sarvam|supabase|billAi|concernAi)[^"']*["']/i);
    });
  }
});
