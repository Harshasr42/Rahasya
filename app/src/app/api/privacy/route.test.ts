import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const m = vi.hoisted(() => ({ calls: [] as string[], errors: {} as Record<string, { code: string }> }));

function from(table: string) {
  let op = "select";
  const q: Record<string, unknown> = {};
  q.select = () => q;
  q.delete = () => ((op = "delete"), q);
  q.limit = () => q;
  q.eq = (k: string, v: string) => (m.calls.push(`${op} ${table} ${k}=${v}`), q);
  q.then = (res: (v: unknown) => unknown) => Promise.resolve(m.errors[table] ? { data: null, error: m.errors[table] } : { data: [{ table }], error: null }).then(res);
  return q;
}
vi.mock("@/lib/server", async (orig) => {
  const real = await orig<typeof import("@/lib/server")>();
  return { ...real, serviceClient: () => null, route: (_b: string, _n: number, h: (r: Request, c: unknown) => Promise<Response>) => (r: Request) => h(r, { userId: "user-1", householdId: "house-1", db: { from } }) };
});
import { DELETE, GET } from "./route";

const req = (method: string) => new Request("http://x/api/privacy", { method });

describe("/api/privacy", () => {
  beforeEach(() => {
    m.calls = [];
    m.errors = {};
  });
  it("exports only the caller's household and skips tables that are not applied", async () => {
    m.errors = { log_entries: { code: "42P01" } };
    const body = (await (await GET(req("GET"), {})).json()) as { data: Record<string, unknown[]> };
    expect(Object.keys(body.data)).toContain("saved_alternatives");
    expect(Object.keys(body.data)).not.toContain("log_entries");
    expect(m.calls.every((c) => c.endsWith("household_id=house-1"))).toBe(true);
  });
  it("refuses to hand out a partial export after a read error", async () => {
    m.errors = { scans: { code: "XX000" } };
    expect((await GET(req("GET"), {})).status).toBe(500);
  });
  it("deletes saved alternatives, never the household, and reports what failed", async () => {
    m.errors = { list_items: { code: "42501" }, saved_products: { code: "PGRST205" } };
    const body = (await (await DELETE(req("DELETE"), {})).json()) as { deleted: string[]; failed: string[] };
    expect(body.deleted).toContain("saved_alternatives");
    expect(body.failed).toEqual(["list_items"]);
    expect(m.calls.some((c) => c.includes("households"))).toBe(false);
    expect(m.calls.every((c) => c.endsWith("household_id=house-1"))).toBe(true);
  });
});
