import { describe, expect, it, vi } from "vitest";
import { GET } from "./route";

vi.mock("next/server", () => ({ connection: async () => {} }));

describe("GET /api/health", () => {
  it("returns 200 with ok, version and an ISO timestamp", async () => {
    const res = await GET();
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.ok).toBe(true);
    expect(typeof body.version).toBe("string");
    expect(new Date(body.timestamp).toISOString()).toBe(body.timestamp);
  });
});
