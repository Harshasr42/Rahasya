import { describe, expect, it } from "vitest";
import { mkdtempSync, writeFileSync, mkdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { checkApiBase, leakedSecrets, publicEnv } from "../scripts/build-mobile.mjs";

describe("mobile build guards", () => {
  const root = mkdtempSync(join(tmpdir(), "rahasya-mobile-"));
  writeFileSync(join(root, ".env.local"), "NEXT_PUBLIC_SUPABASE_URL=https://x.supabase.co\nSUPABASE_SERVICE_ROLE_KEY=service-role-secret-value\nGEMINI_API_KEY='gemini-secret-value-123'\n");

  it("passes only public values to the build", () => {
    expect(publicEnv(root, {} as NodeJS.ProcessEnv)).toEqual({ NEXT_PUBLIC_SUPABASE_URL: "https://x.supabase.co" });
  });
  it("refuses a release without a public https backend", () => {
    expect(checkApiBase(undefined, true)).toBeTruthy();
    for (const bad of ["http://api.example.com", "https://localhost:3000", "https://192.168.1.4", "nonsense"]) expect(checkApiBase(bad, true), bad).toBeTruthy();
    expect(checkApiBase("https://rahasya.example.app", true)).toBeNull();
    expect(checkApiBase(undefined, false)).toBeNull();
  });
  it("finds a server secret that reached the bundle", () => {
    const out = join(root, "out");
    mkdirSync(out);
    writeFileSync(join(out, "a.js"), "const k='gemini-secret-value-123'");
    expect(leakedSecrets(root, out)).toEqual(["GEMINI_API_KEY"]);
    rmSync(root, { recursive: true, force: true });
  });
});

import { checkDeploy } from "../scripts/check-deploy.mjs";
describe("deploy readiness", () => {
  const good = { NEXT_PUBLIC_SUPABASE_URL: "https://x.supabase.co", NEXT_PUBLIC_SUPABASE_ANON_KEY: "a", SUPABASE_SERVICE_ROLE_KEY: "s", NEXT_PUBLIC_TURNSTILE_SITE_KEY: "t", TURNSTILE_SECRET_KEY: "ts", GEMINI_API_KEY: "g", OFF_CONTACT_EMAIL: "ops@example.com", OFF_BASE_URL: "https://world.openfoodfacts.org" };
  it("passes a complete production environment", () => expect(checkDeploy(good).filter((r) => !r.ok)).toEqual([]));
  it("flags sample mode, staging Open Food Facts, a missing provider and a secret with a public name", () => {
    const bad = checkDeploy({ ...good, GEMINI_API_KEY: "", NEXT_PUBLIC_ALLOW_FIXTURES: "1", OFF_BASE_URL: "https://world.openfoodfacts.net", NEXT_PUBLIC_SERVICE_KEY: "x" }).filter((r) => !r.ok).map((r) => r.name);
    expect(bad).toEqual(["GEMINI_API_KEY or ANTHROPIC_API_KEY", "OFF_BASE_URL", "NEXT_PUBLIC_ALLOW_FIXTURES", "NEXT_PUBLIC_SERVICE_KEY"]);
  });
});
