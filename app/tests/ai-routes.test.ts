// The paid bill routes: no AI spend without a sign-in and household quota (bill-extract refuses; bill-summary falls back).
import { beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
vi.spyOn(console, "error").mockImplementation(() => undefined);
const s = vi.hoisted(() => ({ auth: "ok" as "ok" | "none", spend: "ok" as string, spent: 0, ai: vi.fn(), hit: true }));
vi.mock("@/lib/billExtract", () => ({ billExtractAi: (...a: unknown[]) => s.ai(...a) }));
vi.mock("@/lib/billAi", () => ({ billInsightsAi: (...a: unknown[]) => s.ai(...a) }));
vi.mock("@/lib/server", async (orig) => ({
  ...(await orig<typeof import("@/lib/server")>()),
  requireCaller: async () => (s.auth === "ok" ? { householdId: "h", userId: "u", db: {} } : { status: 401, code: "unauthenticated", message: "Sign-in required." }),
  optionalCaller: async () => (s.auth === "ok" ? { householdId: "h" } : null),
  spendAiQuota: async () => (s.spent++, s.spend),
  hit: async () => s.hit,
}));
const extract = (await import("@/app/api/ai/bill-extract/route")).POST;
const summary = (await import("@/app/api/ai/bill-summary/route")).POST;

const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52, 0, 0, 0, 8, 0, 0, 0, 8, 8, 6, 0, 0, 0]);
const ip = () => ({ "x-forwarded-for": `10.1.${Math.floor(Math.random() * 250)}.${Math.floor(Math.random() * 250)}` });
const upload = () => {
  const fd = new FormData();
  fd.append("image", new Blob([PNG], { type: "image/png" }), "bill.png");
  return extract(new Request("http://x/api/ai/bill-extract", { method: "POST", body: fd, headers: ip() }), {});
};
const facts = { facts: [{ id: "f1", kind: "item_amount", item: "Boost", nutrientId: "total_sugars", value: "10", unit: "g", display: "10 g", qty: 1 }] };
const sum = () => summary(new Request("http://x/api/ai/bill-summary", { method: "POST", body: JSON.stringify(facts), headers: ip() }), {});

describe("paid bill routes", () => {
  beforeEach(() => {
    s.auth = "ok";
    s.spend = "ok";
    s.hit = true;
    s.spent = 0;
    s.ai.mockReset();
    s.ai.mockResolvedValue({ ok: false, reason: "provider" });
  });
  it("bill-extract: no sign-in → 401, the AI is not called", async () => {
    s.auth = "none";
    expect((await upload()).status).toBe(401);
    expect(s.ai).not.toHaveBeenCalled();
  });
  it("bill-extract: per-user limit and spent quota stop it before the AI", async () => {
    s.hit = false;
    expect((await upload()).status).toBe(429);
    s.hit = true;
    s.spend = "exhausted";
    const r = await upload();
    expect(r.status).toBe(429);
    expect(((await r.json()) as { error: { code: string } }).error.code).toBe("quota_exhausted");
    s.spend = "unavailable";
    expect((await upload()).status).toBe(503);
    expect(s.ai).not.toHaveBeenCalled();
  });
  it("bill-extract: a signed-in caller with quota reaches the AI", async () => {
    await upload();
    expect(s.ai).toHaveBeenCalledOnce();
  });
  it("bill-extract: an unreadable file costs no quota", async () => {
    const fd = new FormData();
    fd.append("image", new Blob([new Uint8Array([1, 2, 3])], { type: "image/png" }), "x.png");
    const r = await extract(new Request("http://x/api/ai/bill-extract", { method: "POST", body: fd, headers: ip() }), {});
    expect(r.status).toBeGreaterThanOrEqual(400);
    expect(s.ai).not.toHaveBeenCalled();
    expect(s.spent).toBe(0);
  });
  it("bill-summary: signed out or out of quota → standard summary, no AI", async () => {
    s.auth = "none";
    const a = (await (await sum()).json()) as { ai: { reason: string } };
    expect(a.ai.reason).toBe("sign_in");
    s.auth = "ok";
    s.spend = "exhausted";
    expect(((await (await sum()).json()) as { ai: { reason: string } }).ai.reason).toBe("quota");
    expect(s.ai).not.toHaveBeenCalled();
  });
});
