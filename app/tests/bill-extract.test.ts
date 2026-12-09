// Bill reading: one retry on the next model when the provider fails or answers badly, the AI quota spent once, and
// server logs that carry metadata only (never item names, prices, quantities or totals).
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
const s = vi.hoisted(() => ({ spent: 0 }));
vi.mock("@/lib/server", async (orig) => ({
  ...(await orig<typeof import("@/lib/server")>()),
  requireCaller: async () => ({ householdId: "h", userId: "u", db: {} }),
  spendAiQuota: async () => (s.spent++, "ok"),
  hit: async () => true,
  hitIp: async () => true,
}));
const { POST } = await import("@/app/api/ai/bill-extract/route");

const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52, 0, 0, 0, 8, 0, 0, 0, 8, 8, 6, 0, 0, 0]);
const upload = () => {
  const fd = new FormData();
  fd.append("image", new Blob([PNG], { type: "image/png" }), "bill.png");
  return POST(new Request("http://x/api/ai/bill-extract", { method: "POST", body: fd, headers: { "x-forwarded-for": "10.9.9.9" } }), {});
};
const SECRET_ITEMS = { items: [{ name: "SECRETBRAND TOFFEE", suggested_name: "Secretbrand Toffee", pack_text: "77G", qty: "3", unit_price: "41.37", amount: "124.11" }], total: "124.11" };
const gemini = (output: unknown) => new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: typeof output === "string" ? output : JSON.stringify(output) }] } }], modelVersion: "m" }), { status: 200 });

let logs: string[];
beforeEach(() => {
  process.env.GEMINI_API_KEY = "k";
  process.env.GEMINI_MODEL = "model-a, model-b";
  s.spent = 0;
  logs = [];
  for (const k of ["log", "error", "warn", "info"] as const) vi.spyOn(console, k).mockImplementation((...a: unknown[]) => void logs.push(a.map(String).join(" ")));
});
afterEach(() => vi.unstubAllGlobals());

const noBillContent = () => {
  const all = logs.join("\n");
  for (const leak of ["SECRET", "Secret", "TOFFEE", "77G", "41.37", "124.11", "4137", "12411"]) expect(all, leak).not.toContain(leak);
};

describe("bill-extract retry and logging", () => {
  it("a provider failure is retried once on the next model; the quota is spent once; logs hold metadata only", async () => {
    const fetchMock = vi.fn().mockResolvedValueOnce(new Response("SECRETBRAND TOFFEE echoed", { status: 503 })).mockResolvedValueOnce(gemini(SECRET_ITEMS));
    vi.stubGlobal("fetch", fetchMock);
    const r = await upload();
    expect(r.status).toBe(200);
    expect(fetchMock.mock.calls.map((c) => String(c[0]))).toEqual([expect.stringContaining("/model-a:generateContent"), expect.stringContaining("/model-b:generateContent")]);
    expect(s.spent).toBe(1);
    const body = (await r.json()) as { items: { name: string; check: string }[] };
    expect(body.items[0]).toMatchObject({ name: "SECRETBRAND TOFFEE", check: "ok" });
    expect(logs.some((l) => l.includes('"route":"bill_extract"') && l.includes('"lines":1') && l.includes('"attempts":2'))).toBe(true);
    noBillContent();
  });
  it("invalid output is retried too; two failures give 502 with a redacted code only", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValueOnce(gemini("not json SECRETBRAND")).mockResolvedValueOnce(gemini({ nope: "SECRETBRAND 124.11" })));
    const r = await upload();
    expect(r.status).toBe(502);
    expect(s.spent).toBe(1);
    expect(logs.some((l) => l.includes('"error":"invalid_output"'))).toBe(true);
    noBillContent();
  });
  it("a refusal is not retried", async () => {
    const f = vi.fn().mockResolvedValue(new Response(JSON.stringify({ promptFeedback: { blockReason: "SAFETY" } }), { status: 200 }));
    vi.stubGlobal("fetch", f);
    expect((await upload()).status).toBe(502);
    expect(f).toHaveBeenCalledOnce();
    noBillContent();
  });
});
