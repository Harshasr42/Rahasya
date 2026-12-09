// /api/saved with a stand-in table (the real operations stay unverified until 0005 is applied).
import { beforeEach, describe, expect, it, vi } from "vitest";
import { rec } from "@/nutrition/testkit";
import { MAX_SNAPSHOT_BYTES, snapshotBytes, type Snapshot } from "@/saved/snapshot";

const m = vi.hoisted(() => ({ rows: [] as Record<string, unknown>[], error: null as null | { code: string }, seen: [] as Record<string, unknown>[], race: false }));
vi.mock("server-only", () => ({}));

function from() {
  let op = "select";
  let value: Record<string, unknown> = {};
  const where: Record<string, unknown> = {};
  const q: Record<string, unknown> = {};
  const run = (single: boolean) => {
    if (m.error) return { data: null, error: m.error };
    m.seen.push({ op, ...where });
    const hit = m.rows.filter((r) => Object.entries(where).every(([k, v]) => r[k] === v));
    // Another request for the same row lands between this one's lookup and its insert.
    if (op === "insert" && m.race) {
      m.race = false;
      m.rows.push({ id: "00000000-0000-4000-8000-000000000009", ...value });
      return { data: null, error: { code: "23505" } };
    }
    if (op === "insert") {
      const row = { id: `00000000-0000-4000-8000-00000000000${m.rows.length}`, ...value };
      m.rows.push(row);
      return { data: row, error: null };
    }
    if (op === "update") hit.forEach((r) => Object.assign(r, value));
    if (op === "delete") m.rows = m.rows.filter((r) => !hit.includes(r));
    return { data: single ? (hit[0] ?? null) : hit, error: null };
  };
  for (const name of ["insert", "update"]) q[name] = (v: Record<string, unknown>) => ((op = name), (value = v), q);
  q.delete = () => ((op = "delete"), q);
  q.eq = (k: string, v: unknown) => ((where[k] = v), q);
  q.match = (o: object) => (Object.assign(where, o), q);
  for (const name of ["select", "order", "limit"]) q[name] = () => q;
  q.single = async () => run(true);
  q.maybeSingle = async () => run(true);
  q.then = (res: (v: unknown) => unknown) => Promise.resolve(run(false)).then(res);
  return q;
}
vi.mock("@/lib/server", async (orig) => {
  const real = await orig<typeof import("@/lib/server")>();
  return { ...real, route: (_b: string, _n: number, h: (r: Request, c: unknown) => Promise<Response>) => (r: Request) => h(r, { householdId: "house-1", db: { from } }) };
});
import { DELETE, GET, PATCH, POST } from "./route";

const side = { ref: "off:8901063139374", name: "Bourbon", brand: "Britannia", variant: null, barcode: "8901063139374", source: "open_food_facts" as const, confirmed: false, retrievedAt: null, lastModified: null, categories: ["en:biscuits"], allergens: null, ingredients: null, nutrients: [rec({ basis: "per_100g" })] };
const snapshot: Snapshot = { v: 1, sample: false, goal: "total_sugars", portion: { value: "30", unit: "g" }, original: side, alternative: { ...side, ref: "8901491101837" } };
const req = (method: string, body?: unknown) => new Request("http://x/api/saved", { method, body: body === undefined ? undefined : JSON.stringify(body) });
const items = async () => ((await (await GET(req("GET"), {})).json()) as { items: { id: string; savedAt: string | null; feedback: string | null }[] }).items;

describe("/api/saved", () => {
  beforeEach(() => {
    m.rows = [];
    m.seen = [];
    m.error = null;
    m.race = false;
  });
  it("a double tap that loses the insert race still reports success, with one row", async () => {
    m.race = true;
    const r = await POST(req("POST", { snapshot, saved: true }), {});
    expect(r.status).toBe(200);
    expect(((await r.json()) as { item: { savedAt: string | null } }).item.savedAt).not.toBeNull();
    expect(m.rows).toHaveLength(1);
  });
  it("a snapshot over 32 KB is refused by name, before the database", async () => {
    const wide = { ...side, ingredients: "ಸ".repeat(2000), categories: Array(40).fill("ಸ".repeat(120)) };
    const big: Snapshot = { ...snapshot, original: wide, alternative: { ...wide, source: "open_food_facts", ref: "8901491101837" } };
    expect(snapshotBytes(big)).toBeGreaterThan(MAX_SNAPSHOT_BYTES);
    const r = await POST(req("POST", { snapshot: big, saved: true }), {});
    expect(r.status).toBe(413);
    expect(((await r.json()) as { error: { code: string } }).error.code).toBe("snapshot_too_large");
    expect(m.seen).toHaveLength(0);
  });
  it("saves once, under the household from the token, and every query is scoped to it", async () => {
    expect((await POST(req("POST", { snapshot, saved: true }), {})).status).toBe(201);
    expect((await POST(req("POST", { snapshot, saved: true }), {})).status).toBe(200);
    expect(m.rows).toHaveLength(1);
    expect(m.rows[0].household_id).toBe("house-1");
    await items();
    expect(m.seen.filter((s) => s.op !== "insert").every((s) => s.household_id === "house-1")).toBe(true);
  });
  it("refuses a household in the body, sample data, family keys and empty requests", async () => {
    const bad = [
      { snapshot, saved: true, household_id: "other" },
      { snapshot: { ...snapshot, sample: true }, saved: true },
      { snapshot: { ...snapshot, members: [] }, saved: true },
      { snapshot: { ...snapshot, original: { ...side, health: "x" } }, saved: true },
      { snapshot, saved: false },
    ];
    for (const b of bad) expect((await POST(req("POST", b), {})).status).toBe(400);
    expect(m.rows).toHaveLength(0);
  });
  it("feedback alone does not save and never replaces the saved snapshot", async () => {
    await POST(req("POST", { snapshot, saved: false, feedback: "not_relevant" }), {});
    expect(await items()).toMatchObject([{ savedAt: null, feedback: "not_relevant" }]);
    await POST(req("POST", { snapshot, saved: true }), {});
    await POST(req("POST", { snapshot: { ...snapshot, portion: { value: "99", unit: "g" } }, saved: false, feedback: "like" }), {});
    expect((m.rows[0].snapshot as Snapshot).portion.value).toBe("30");
  });
  it("remove keeps feedback; clearing the last thing deletes the row", async () => {
    await POST(req("POST", { snapshot, saved: true, feedback: "like" }), {});
    const [{ id }] = await items();
    await DELETE(req("DELETE", { id }), {});
    expect(await items()).toMatchObject([{ savedAt: null, feedback: "like" }]);
    await PATCH(req("PATCH", { id, feedback: null }), {});
    expect(m.rows).toHaveLength(0);
    expect((await DELETE(req("DELETE", { id }), {})).status).toBe(404);
  });
  it("an unapplied migration is reported, never a pretend success", async () => {
    m.error = { code: "PGRST205" };
    for (const r of [await POST(req("POST", { snapshot, saved: true }), {}), await GET(req("GET"), {})]) {
      expect(r.status).toBe(503);
      expect(((await r.json()) as { error: { code: string } }).error.code).toBe("not_ready");
    }
  });
});
