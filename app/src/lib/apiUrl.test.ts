import { afterEach, describe, expect, it, vi } from "vitest";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

describe("apiUrl", () => {
  afterEach(() => vi.unstubAllEnvs());
  it("is the same origin on the web and the hosted backend in the app build", async () => {
    vi.resetModules();
    expect((await import("./apiUrl")).apiUrl("/api/x")).toBe("/api/x");
    vi.stubEnv("NEXT_PUBLIC_API_BASE", "https://backend.example/");
    vi.resetModules();
    expect((await import("./apiUrl")).apiUrl("/api/x")).toBe("https://backend.example/api/x");
  });
  it("no client code calls a relative API path directly", () => {
    const files = (dir: string): string[] => readdirSync(dir).flatMap((n) => (statSync(join(dir, n)).isDirectory() ? files(join(dir, n)) : [join(dir, n)]));
    const src = join(__dirname, "..");
    const offenders = files(src)
      .filter((f) => /\.tsx?$/.test(f) && !/\.test\./.test(f) && !f.includes(join("app", "api")))
      .filter((f) => /fetch\(\s*["'`]\/api/.test(readFileSync(f, "utf8")));
    expect(offenders).toEqual([]);
  });
});
