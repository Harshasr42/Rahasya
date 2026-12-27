// /api/products/resolve and /estimate through the real route code: never "not found", no paid step without a sign-in,
// quota and daily cap, and nothing personal accepted.
import { beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
vi.spyOn(console, "info").mockImplementation(() => undefined);
vi.spyOn(console, "error").mockImplementation(() => undefined);
const s = vi.hoisted(() => ({ auth: true, cap: true, quota: "ok", spent: 0, ai: vi.fn(), search: vi.fn(), tried: null as null | string, saved: [] as unknown[] }));
vi.mock("@/lib/aiJson", () => ({ aiJson: s.ai }));
vi.mock("@/lib/extractor", () => ({ extractProvider: () => "gemini" }));
vi.mock("@/products/discover.server", () => ({ discover: async (code: string) => ({ kind: "none", verdict: "none", reasons: [], scannedCode: code, canonicalCode: null, providers: [], attempts: [] }) }));
vi.mock("@/lib/nutrition-resolver/layers/layer3-web", async (orig) => ({ ...(await orig<object>()), braveSearch: () => s.search }));
const caller = { userId: "u", householdId: "h", db: {} };
vi.mock("@/lib/server", async (orig) => ({
  ...(await orig<typeof import("@/lib/server")>()),
  publicRoute: (_b: string, _n: number, h: unknown) => h,
  requireCaller: async () => (s.auth ? caller : { status: 401, code: "unauthenticated", message: "Sign-in required." }),
  optionalCaller: async () => (s.auth ? caller : null),
  hit: async () => true,
  hitIp: async (_ip: string, bucket: string) => (bucket === "resolver_web_day" ? s.cap : true),
  spendAiQuota: async () => (s.spent++, s.quota),
  anonClient: () => null,
  serviceClient: () => ({
    rpc: async () => ({ data: null, error: { code: "PGRST202" } }), // 0009 not applied
    from: () => { const q = { select: () => q, eq: () => q, maybeSingle: async () => ({ data: s.tried ? { checked_at: s.tried } : null }), upsert: async (r: unknown) => (s.saved.push(r), { error: null }) }; return q; },
  }),
}));
const resolve = (await import("@/app/api/products/resolve/route")).POST as (r: Request) => Promise<Response>;
const estimate = (await import("@/app/api/products/estimate/route")).POST as (r: Request) => Promise<Response>;
const CODE = "8902579000738";
const call = async (h: typeof resolve, body: unknown, auth = true) => { const r = await h(new Request("http://x/api", { method: "POST", body: JSON.stringify(body), headers: auth ? { authorization: "Bearer t" } : {} })); return { status: r.status, body: (await r.json()) as Record<string, unknown> }; };
const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52, 0, 0, 0, 8, 0, 0, 0, 8, 8, 6, 0, 0, 0]);
const snap = async (o: object, bytes: Uint8Array = PNG) => {
  s.ai.mockResolvedValue({ ok: true, output: { kind: "unclear", brand: null, name: null, flavour: null, net_quantity: null, ingredients: null, allergens: null, food_ids: [], ...o } });
  const f = new FormData();
  f.set("image", new Blob([bytes.slice().buffer], { type: "image/png" }), "a.png");
  f.set("barcode", CODE);
  const r = await estimate(new Request("http://x/api", { method: "POST", body: f }));
  return { status: r.status, body: (await r.json()) as Record<string, unknown> };
};

beforeEach(() => {
  Object.assign(s, { auth: true, cap: true, quota: "ok", spent: 0, tried: null, saved: [] });
  s.ai.mockReset();
  s.search.mockReset().mockResolvedValue([]);
  process.env.BRAVE_SEARCH_API_KEY = "k";
  delete process.env.RESOLVER_WEB_DAILY_MAX;
});

describe("/api/products/resolve", () => {
  it("an unknown barcode is 200 with a next step, never a 404", async () => {
    expect(await call(resolve, { barcode: CODE }, false)).toMatchObject({ status: 200, body: { next: "capture_label", web: "sign_in", view: null } });
  });
  it("without a key, or with the cap at 0 or mistyped, the web step is off", async () => {
    process.env.RESOLVER_WEB_DAILY_MAX = "lots";
    expect((await call(resolve, { barcode: CODE, web: true })).body.web).toBe("off");
    delete process.env.RESOLVER_WEB_DAILY_MAX;
    delete process.env.BRAVE_SEARCH_API_KEY;
    expect((await call(resolve, { barcode: CODE, web: true })).body.web).toBe("off");
    expect(s.search).not.toHaveBeenCalled();
  });
  it("no paid search when signed out, over the daily cap, out of quota, or already tried", async () => {
    s.auth = false;
    await call(resolve, { barcode: CODE, web: true });
    s.auth = true;
    s.cap = false;
    expect((await call(resolve, { barcode: CODE, web: true })).body.web).toBe("limit");
    expect(s.spent).toBe(0);
    s.cap = true;
    s.quota = "exhausted";
    expect((await call(resolve, { barcode: CODE, web: true })).body.web).toBe("limit");
    s.tried = new Date().toISOString();
    expect((await call(resolve, { barcode: CODE, web: true })).body.web).toBe("tried");
    expect(s.search).not.toHaveBeenCalled();
  });
  it("a search that finds nothing is noted with a date only, so it is not paid for again; a failed one is not", async () => {
    await call(resolve, { barcode: CODE, web: true });
    expect(s.saved).toEqual([{ barcode: `0${CODE}`, found: false, checked_at: expect.any(String) }]);
    s.saved = [];
    s.search.mockResolvedValue(null);
    await call(resolve, { barcode: CODE, web: true });
    expect(s.saved).toEqual([]);
  });
  it("accepts a barcode only", async () => {
    for (const b of [{}, { barcode: CODE, member: "Amma" }, { barcode: "" }]) expect((await call(resolve, b)).status).toBe(400);
  });
});

describe("/api/products/estimate", () => {
  it("text is free and needs no sign-in or AI", async () => {
    s.auth = false;
    expect((await call(estimate, { query: "samosa" }, false)).body).toMatchObject({ status: "foods", foods: [{ id: "samosa" }] });
    expect((await call(estimate, { foodId: "samosa" }, false)).body).toMatchObject({ status: "estimate", payload: { energy_kcal: 310, confidence_badge: "estimated" }, view: { estimated: true } });
    expect((await call(estimate, { foodId: "nope" }, false)).status).toBe(404);
    expect(s.ai).not.toHaveBeenCalled();
  });
  it("a photo needs a sign-in and quota, and a bad file costs nothing", async () => {
    s.auth = false;
    expect((await snap({})).status).toBe(401);
    s.auth = true;
    expect((await snap({}, new Uint8Array([1, 2, 3]))).status).toBe(415);
    expect(s.spent).toBe(0);
    s.quota = "exhausted";
    expect((await snap({})).status).toBe(429);
    expect(s.ai).not.toHaveBeenCalled();
  });
  it("food without a packet: choices to confirm, never an answer by itself", async () => {
    expect((await snap({ kind: "food", food_ids: ["samosa", "made_up"] })).body).toEqual({ status: "choose_food", foods: [{ id: "samosa", name: "Samosa", portions: expect.any(Array) }] });
  });
  it("an ingredient photo: an estimate, and the packet's own words answer allergy questions", async () => {
    const r = await snap({ kind: "ingredients", ingredients: "Wheat flour (62%), sugar, palm oil, milk solids (2%), salt", allergens: "May contain nuts" });
    expect(r.body).toMatchObject({ status: "estimate", view: { clears: true, estimated: true }, payload: { allergens: ["milk", "wheat_gluten"], allergens_checked: true, confidence_badge: "estimated" } });
  });
  it("a pack front with no bigger pack known asks for the ingredients; an unclear photo asks again", async () => {
    expect((await snap({ kind: "pack_front", brand: "Parle", name: "Frooti" })).body).toMatchObject({ status: "need_ingredients", front: { name: "Frooti" } });
    expect((await snap({})).body).toEqual({ status: "retake" });
    expect((await snap({ kind: "nutrition_table" })).body).toEqual({ status: "use_label_reader" });
  });
});
