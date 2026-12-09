import { afterEach, describe, expect, it, vi } from "vitest";

async function gate(nodeEnv: string, allow?: string) {
  vi.resetModules();
  vi.stubEnv("NODE_ENV", nodeEnv);
  vi.stubEnv("NEXT_PUBLIC_ALLOW_FIXTURES", allow);
  const g = await import("./gate");
  return { on: g.FIXTURES_ENABLED, param: g.fixtureParam(new URLSearchParams("fixture=clear")) };
}

describe("sample mode gate", () => {
  afterEach(() => vi.unstubAllEnvs());
  it("production ignores ?fixture=", async () => {
    expect(await gate("production")).toEqual({ on: false, param: null });
  });
  it.each(["0", "true", ""])("production stays off unless the flag is exactly 1 (got %j)", async (v) => {
    expect((await gate("production", v)).on).toBe(false);
  });
  it("development and the e2e build keep fixtures", async () => {
    expect(await gate("development")).toEqual({ on: true, param: "clear" });
    expect(await gate("production", "1")).toEqual({ on: true, param: "clear" });
  });
});
