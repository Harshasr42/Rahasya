// Route tests for the Review Nutrition flows: /api/extract (AI mocked — no paid call), nutrient PATCH, confirm and
// column choice. Auth, rate limits and the database are replaced; the route logic itself runs for real.
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { NutrientRecord } from "@/types/nutrition";

const m = vi.hoisted(() => ({
  writes: [] as { table: string; op: string; value?: unknown; filters: unknown[][] }[],
  scan: null as { scan: { id: string }; product: object; nutrients: unknown[] } | null,
  caller: null as unknown,
  hitOk: true,
  extract: vi.fn(),
  turnstileOk: true,
  quota: true,
  quotas: [] as boolean[],
  rpcCalls: 0,
  findings: [] as { nutrients: string[] }[],
  packStored: false,
  after: [] as Promise<void>[],
  shared: [] as unknown[],
}));

function chain(table: string) {
  const w = { table, op: "select", value: undefined as unknown, filters: [] as unknown[][] };
  const result = () => {
    if (w.op !== "select") m.writes.push(w);
    if (table === "scans" && w.op === "insert") return { data: { id: "scan-1", created_at: "2026-12-08T00:00:00.000Z" }, error: null };
    if (table === "extract_idempotency" && w.op === "select") return { data: null, error: null };
    return { data: [{ id: "n1" }], error: null };
  };
  const q: Record<string, unknown> = {};
  for (const op of ["update", "delete", "insert", "upsert"]) q[op] = (v?: unknown) => ((w.op = op), (w.value = v), q);
  for (const f of ["eq", "in", "gte"]) q[f] = (...a: unknown[]) => (w.filters.push([f, ...a]), q);
  q.select = () => q;
  q.single = async () => result();
  q.maybeSingle = async () => result();
  q.then = (res: (v: unknown) => unknown) => Promise.resolve(result()).then(res);
  return q;
}
const caller = { userId: "u", householdId: "house-123456", db: { from: chain, rpc: async () => (m.rpcCalls++, { data: m.quotas.length ? m.quotas.shift() : m.quota, error: null }) } };

vi.mock("server-only", () => ({}));
vi.mock("@/lib/server", async (orig) => {
  const real = await orig<typeof import("@/lib/server")>();
  return {
    ...real,
    route: (_b: string, _n: number, h: (r: Request, c: unknown, ctx: unknown) => Promise<Response>) => (r: Request, ctx: unknown) => h(r, caller, ctx),
    requireCaller: async () => caller,
    hit: async () => m.hitOk,
    hitIp: async () => m.hitOk,
  };
});
vi.mock("@/lib/loaders", () => ({ loadScan: async () => m.scan }));
vi.mock("@/lib/extractor", () => ({ extractProvider: () => "mock", extractModel: () => "mock-model", extractLabel: m.extract }));
vi.mock("@/lib/turnstile", () => ({ verifyTurnstile: async () => ({ ok: m.turnstileOk }) }));
vi.mock("@/lib/upload", () => ({ MAX_BYTES: 5 * 1024 * 1024, checkUpload: () => ({ ok: true, type: "image/jpeg" }) }));
const PACK = { ingredients: "Wheat flour", allergenStatement: null, mayContainStatement: null, vegMark: "green", claims: ["Low fat"], bestBefore: null, mfgDate: null, unreadable: [] };
vi.mock("@/nutrition/extraction", () => ({
  mapExtraction: (o: { retake?: boolean; nutrients?: unknown[] }) =>
    o.retake ? { status: "retake", issues: ["blur"] } : { status: "ok", product: { name: "Millet Cereal" }, nutrients: o.nutrients ?? [{ nutrientId: "protein" }], pack: PACK },
  toPackText: () => PACK,
}));
vi.mock("@/nutrition/sanity", async (orig) => ({ ...(await orig<object>()), checkSanity: () => ({ findings: m.findings, state: m.findings.length ? "suspicious" : "consistent" }) }));
vi.mock("next/server", () => ({ after: (f: () => Promise<void>) => void m.after.push(f()) }));
vi.mock("@/catalogue/share", () => ({ shareContribution: async (_c: unknown, row: unknown) => (m.shared.push(row), { ok: true }) }));
vi.mock("@/lib/scanRows", () => ({
  NUT_COLS: "*",
  SCAN_COLS: "*",
  scanCols: () => "*",
  packStored: () => m.packStored,
  packToRow: () => ({ ingredients_text: "Wheat flour" }),
  recordToRow: (n: object) => n,
  rowToRecord: (n: object) => n,
}));

import { POST as extract } from "./extract/route";
import { POST as confirm } from "./scans/[id]/confirm/route";
import { POST as column } from "./scans/[id]/column/route";
import { PATCH } from "./scans/[id]/nutrients/[nid]/route";

const rec = (o: Partial<NutrientRecord>) => ({
  id: "11111111-1111-4111-8111-111111111111", nutrientId: "protein", printedName: "Protein", declaredValue: "11.3", declaredUnit: "g", basis: "per_100g",
  extractionState: "awaiting_confirmation", source: "package_photo", unavailableReason: null, servingQty: "30", servingUnit: "g", ...o,
});
const A = "11111111-1111-4111-8111-111111111111";
const B = "22222222-2222-4222-8222-222222222222";
const post = (body: unknown, method = "POST") => new Request("http://x/api", { method, body: JSON.stringify(body) });
const params = <T,>(p: T) => ({ params: Promise.resolve(p) });
const scanOf = (...n: unknown[]) => ({ scan: { id: "s1" }, product: { name: "x" }, nutrients: n });

beforeEach(() => {
  m.writes.length = 0;
  m.scan = scanOf(rec({}));
  m.hitOk = true;
  m.turnstileOk = true;
  m.quota = true;
  m.quotas = [];
  m.rpcCalls = 0;
  m.findings = [];
  m.packStored = false;
  m.after = [];
  m.shared = [];
  m.extract.mockReset().mockResolvedValue({ ok: true, model: "mock-model", output: { product: {} } });
});

describe("POST /api/extract (AI mocked)", () => {
  const send = (over: Record<string, string | Blob | null> = {}) => {
    const f = new FormData();
    const all: Record<string, string | Blob | null> = { image: new Blob([new Uint8Array([1])]), turnstileToken: "t", idempotencyKey: "key-12345678", qualityVersion: "QUALITY_V1", ...over };
    for (const [k, v] of Object.entries(all)) if (v !== null) f.set(k, v);
    return extract(new Request("http://x/api/extract", { method: "POST", body: f }));
  };
  it("returns the mapped values", async () => {
    const r = await send();
    expect(r.status).toBe(200);
    expect(await r.json()).toMatchObject({ status: "ok", scanId: "scan-1" });
    expect(m.extract).toHaveBeenCalledTimes(1);
  });
  it("sends the three photos in ONE model call, nutrition first, and returns the packet text (T1)", async () => {
    const r = await send({ image_front: new Blob([new Uint8Array([3])]), image_ingredients: new Blob([new Uint8Array([2])]) });
    expect(await r.json()).toMatchObject({ status: "ok", pack: { claims: ["Low fat"] } });
    expect(m.extract).toHaveBeenCalledTimes(1);
    expect((m.extract.mock.calls[0][0] as { slot: string }[]).map((i) => i.slot)).toEqual(["nutrition", "ingredients", "front"]);
  });
  it("writes the packet columns only when migration 0008 is marked applied", async () => {
    await send();
    expect(m.writes.find((w) => w.table === "scans" && w.op === "insert")?.value).not.toHaveProperty("ingredients_text");
    m.writes.length = 0;
    m.packStored = true;
    await send();
    expect(m.writes.find((w) => w.table === "scans" && w.op === "insert")?.value).toMatchObject({ ingredients_text: "Wheat flour" });
  });
  it("refuses an extra photo that is not a file", async () => {
    expect((await send({ image_front: "not-a-file" })).status).toBe(400);
    expect(m.extract).not.toHaveBeenCalled();
  });
  it("a retake verdict returns no values and removes the empty scan", async () => {
    m.extract.mockResolvedValue({ ok: true, model: "mock-model", output: { retake: true, product: {} } });
    expect(await (await send()).json()).toEqual({ status: "retake", issues: ["blur"] });
    expect(m.writes.some((w) => w.table === "scans" && w.op === "delete")).toBe(true);
  });
  it.each([
    ["timeout", 504],
    ["error", 502],
  ])("a provider %s is a typed %i", async (reason, status) => {
    m.extract.mockResolvedValue({ ok: false, reason });
    expect((await send()).status).toBe(status);
  });
  it("never calls the model without a valid human check, key, image or quota", async () => {
    m.turnstileOk = false;
    expect((await send()).status).toBe(403);
    m.turnstileOk = true;
    expect((await send({ idempotencyKey: "x" })).status).toBe(400);
    expect((await send({ image: null })).status).toBe(400);
    m.quota = false;
    expect((await send()).status).toBe(429);
    m.quota = true;
    m.hitOk = false;
    expect((await send()).status).toBe(429);
    expect(m.extract).not.toHaveBeenCalled();
  });

  describe("a label that passes every check", () => {
    const label = (state = "awaiting_confirmation") => m.extract.mockResolvedValue({ ok: true, model: "mock-model", output: { product: {}, nutrients: [rec({ extractionState: state as never })] } });
    const saved = () => (m.writes.find((w) => w.table === "scan_nutrients" && w.op === "insert")?.value as { evidenceStatus?: string }[])[0];
    it("is usable at once, and says so", async () => {
      label();
      expect(await (await send()).json()).toMatchObject({ accepted: true });
      expect(saved().evidenceStatus).toBe("live_decoded");
    });
    it("a doubtful row keeps the whole label waiting for the user, and nothing is shared", async () => {
      label("needs_review");
      expect(await (await send({ share: "1", barcode: "8901063011236" })).json()).toMatchObject({ accepted: false });
      expect(saved().evidenceStatus).not.toBe("live_decoded");
      expect(m.shared).toEqual([]);
    });
    it("is shared only with share=1 and a real barcode", async () => {
      label();
      await send({ barcode: "8901063011236" });
      await send({ share: "1" });
      await send({ share: "1", barcode: "2000000000015" });
      expect(m.after).toEqual([]);
    });
  });

  describe("T4 second read", () => {
    const sodium = (v: string) => rec({ nutrientId: "sodium", declaredValue: v, declaredUnit: "mg" });
    const reads = (...vals: string[]) => vals.forEach((v) => m.extract.mockResolvedValueOnce({ ok: true, model: "mock-model", output: { product: {}, nutrients: [sodium(v)] } }));
    const saved = () => m.writes.find((w) => w.table === "scan_nutrients" && w.op === "insert")?.value as { extractionState: string }[];

    it("a clean read makes no second call and uses quota once", async () => {
      const body = await (await send()).json();
      expect(m.extract).toHaveBeenCalledTimes(1);
      expect(m.rpcCalls).toBe(1);
      expect(body).not.toHaveProperty("secondRead");
    });
    it("re-asks only the flagged rows, once, and uses quota for it", async () => {
      m.findings = [{ nutrients: ["sodium"] }];
      reads("400", "400");
      const body = await (await send()).json();
      expect(m.extract).toHaveBeenCalledTimes(2);
      expect(m.extract.mock.calls[1][1]).toEqual(["sodium"]);
      expect(m.rpcCalls).toBe(2);
      expect(body.secondRead).toEqual({ status: "done", agreed: ["sodium"], disagreed: [] });
      expect(saved()[0].extractionState).toBe("awaiting_confirmation");
    });
    it("disagreement stores the row as needs_review (the user must verify), keeping the first value", async () => {
      m.findings = [{ nutrients: ["sodium"] }];
      reads("400", "40");
      const body = await (await send()).json();
      expect(body.secondRead).toEqual({ status: "done", agreed: [], disagreed: ["sodium"] });
      expect(saved()[0]).toMatchObject({ declaredValue: "400", extractionState: "needs_review" });
    });
    it("no quota left → no second call; the first read is kept and the skip is reported", async () => {
      m.findings = [{ nutrients: ["sodium"] }];
      m.quotas = [true, false];
      reads("400");
      const body = await (await send()).json();
      expect(m.extract).toHaveBeenCalledTimes(1);
      expect(body).toMatchObject({ status: "ok", secondRead: { status: "skipped", reason: "quota", fields: ["sodium"] } });
    });
    it("a failed second call keeps the first read and reports the skip", async () => {
      m.findings = [{ nutrients: ["sodium"] }];
      reads("400");
      m.extract.mockResolvedValueOnce({ ok: false, reason: "timeout" });
      const r = await send();
      expect(r.status).toBe(200);
      expect((await r.json()).secondRead).toMatchObject({ status: "skipped", reason: "provider" });
    });
    it("a second read that cannot see the table marks every target for the user to verify", async () => {
      m.findings = [{ nutrients: ["sodium"] }];
      reads("400");
      m.extract.mockResolvedValueOnce({ ok: true, model: "mock-model", output: { retake: true, product: {} } });
      expect((await (await send()).json()).secondRead).toEqual({ status: "done", agreed: [], disagreed: ["sodium"] });
      expect(saved()[0].extractionState).toBe("needs_review");
    });
  });
});

describe("PATCH nutrient", () => {
  const patch = (body: unknown, nid = A) => PATCH(post(body, "PATCH"), params({ id: "s1", nid }));
  it("saves a correction and keeps the original value", async () => {
    expect((await patch({ declaredValue: "12", declaredUnit: "g", basis: "per_100g" })).status).toBe(200);
    expect(m.writes[0].value).toMatchObject({ declared_value: "12", extraction_state: "corrected_by_user", original_value: "11.3" });
  });
  it("clearing a value stores null with a reason, never 0", async () => {
    await patch({ declaredValue: null, declaredUnit: null, basis: "per_100g" });
    expect(m.writes[0].value).toMatchObject({ declared_value: null, declared_unit: null, unavailable_reason: "not_declared" });
  });
  it("refuses a wrong unit, a negative value and an unknown row without writing", async () => {
    expect((await patch({ declaredValue: "12", declaredUnit: "kcal", basis: "per_100g" })).status).toBe(400);
    expect((await patch({ declaredValue: "-1", declaredUnit: "g", basis: "per_100g" })).status).toBe(400);
    expect((await patch({ declaredValue: "1", declaredUnit: "g", basis: "per_100g" }, B)).status).toBe(404);
    expect(m.writes).toHaveLength(0);
  });
});

describe("POST confirm", () => {
  it("confirms only rows that are awaiting confirmation with a value", async () => {
    m.scan = scanOf(rec({}), rec({ id: B, nutrientId: "sodium", extractionState: "needs_review" }));
    expect((await confirm(post({ nutrientIds: [A, B] }), params({ id: "s1" }))).status).toBe(200);
    expect(m.writes[0].filters).toContainEqual(["in", "id", [A]]);
  });
  it("another household's scan is a 404", async () => {
    m.scan = null;
    expect((await confirm(post({ nutrientIds: [A] }), params({ id: "s1" }))).status).toBe(404);
    expect(m.writes).toHaveLength(0);
  });
  it("rejects a malformed body", async () => {
    expect((await confirm(post({ nutrientIds: "all" }), params({ id: "s1" }))).status).toBe(400);
  });
});

describe("POST column", () => {
  it("drops the other column's rows only", async () => {
    m.scan = scanOf(rec({}), rec({ id: B, basis: "per_serving", declaredValue: "9" }));
    expect((await column(post({ keep: "per_100g" }), params({ id: "s1" }))).status).toBe(200);
    const del = m.writes.find((w) => w.op === "delete")!;
    expect(del.filters).toContainEqual(["in", "id", [B]]);
  });
  it("rejects an unknown column", async () => {
    expect((await column(post({ keep: "per_pack" }), params({ id: "s1" }))).status).toBe(400);
  });
});
