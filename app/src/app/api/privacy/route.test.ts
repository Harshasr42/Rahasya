import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const m = vi.hoisted(() => ({ calls: [] as string[], errors: {} as Record<string, { code: string }>, applied0007: false }));
// The shared-catalogue functions (0007): absent until applied (PostgREST answers PGRST202).
const rpc = async (fn: string) => (m.calls.push(`rpc ${fn}`), m.applied0007 ? { data: fn === "my_contributions" ? [{ id: "k1", contributor_id: "c1" }] : 1, error: null } : { data: null, error: { code: "PGRST202" } });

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
  return { ...real, serviceClient: () => null, route: (_b: string, _n: number, h: (r: Request, c: unknown) => Promise<Response>) => (r: Request) => h(r, { userId: "user-1", householdId: "house-1", db: { from, rpc } }) };
});
import { DELETE, GET } from "./route";

const req = (method: string) => new Request("http://x/api/privacy", { method });

describe("/api/privacy", () => {
  beforeEach(() => {
    m.calls = [];
    m.errors = {};
    m.applied0007 = false;
  });
  it("exports only the caller's household and skips tables that are not applied", async () => {
    m.errors = { log_entries: { code: "42P01" } };
    const body = (await (await GET(req("GET"), {})).json()) as { data: Record<string, unknown[]> };
    expect(Object.keys(body.data)).toContain("saved_alternatives");
    expect(Object.keys(body.data)).not.toContain("log_entries");
    expect(m.calls.filter((c) => !c.startsWith("rpc")).every((c) => c.endsWith("household_id=house-1"))).toBe(true);
    expect(Object.keys(body.data)).not.toContain("contributions"); // 0007 not applied: skipped, not an error
  });
  it("with 0007 applied: exports the caller's shared entries and contributor id; delete removes them", async () => {
    m.applied0007 = true;
    const body = (await (await GET(req("GET"), {})).json()) as { data: Record<string, unknown[]> };
    expect(body.data.contributions).toEqual([{ id: "k1", contributor_id: "c1" }]);
    expect(body.data.contributor).toBeDefined();
    const del = (await (await DELETE(req("DELETE"), {})).json()) as { deleted: string[]; failed: string[] };
    expect(del.deleted).toContain("contributions");
    expect(m.calls).toContain("rpc delete_my_contributions");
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
    expect(m.calls.filter((c) => !c.startsWith("rpc")).every((c) => c.endsWith("household_id=house-1"))).toBe(true);
  });
});
