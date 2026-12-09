// /api/ai/concern-draft: AI output is guarded; timeout / invalid JSON / invented numbers / forbidden wording → template.
import { describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
const ai = vi.fn();
const session = vi.hoisted(() => ({ caller: { householdId: "h" } as object | null, spend: "ok" as string }));
vi.mock("@/lib/server", async (orig) => ({ ...(await orig<typeof import("@/lib/server")>()), optionalCaller: async () => session.caller, spendAiQuota: async () => session.spend }));
vi.mock("@/lib/concernAi", () => ({ concernDraftAi: (...a: unknown[]) => ai(...a) }));
vi.spyOn(console, "error").mockImplementation(() => undefined); // limiter falls back to memory (no DB in tests)
const { POST } = await import("@/app/api/ai/concern-draft/route");

const body = { facts: ["Product: Glucon-D", "Batch: AB12", "Describe: says 0 g sugar"], userText: "says 0 g sugar", categoryLabel: "Misleading claim", notAvailable: "not available" };
const call = async (b: unknown) => {
  const r = await POST(new Request("http://localhost/api/ai/concern-draft", { method: "POST", headers: { "x-forwarded-for": `10.0.0.${Math.floor(Math.random() * 250)}` }, body: JSON.stringify(b) }), {});
  return { status: r.status, json: (await r.json()) as { draft: string; source: string; reason?: string } };
};

describe("concern draft route", () => {
  it("without a sign-in, or with no quota left, the AI is never called and the standard draft is returned", async () => {
    ai.mockClear();
    session.caller = null;
    expect((await call(body)).json).toMatchObject({ source: "template", reason: "sign_in" });
    session.caller = { householdId: "h" };
    session.spend = "exhausted";
    expect((await call(body)).json).toMatchObject({ source: "template", reason: "quota" });
    session.spend = "unavailable";
    expect((await call(body)).json).toMatchObject({ source: "template", reason: "quota" });
    expect(ai).not.toHaveBeenCalled();
    session.spend = "ok";
  });
  it("a clean AI draft is returned as AI", async () => {
    ai.mockResolvedValueOnce({ ok: true, draft: "Dear Officer, Glucon-D batch AB12 says 0 g sugar. Please check.", model: "m" });
    expect((await call(body)).json.source).toBe("ai");
  });
  it.each([
    [{ ok: false, reason: "timeout" }, "timeout"],
    [{ ok: false, reason: "invalid_output" }, "invalid_output"],
    [{ ok: true, draft: "It has 45 g sugar.", model: "m" }, "invented_number"],
    [{ ok: true, draft: "Your complaint has been submitted.", model: "m" }, "forbidden_wording"],
  ])("%j → template (%s)", async (r, reason) => {
    ai.mockResolvedValueOnce(r);
    const { json } = await call(body);
    expect(json).toMatchObject({ source: "template", reason });
    expect(json.draft).toContain("Batch: AB12");
  });
  it("bad body → 400 (extra fields, too many facts)", async () => {
    expect((await call({ ...body, phone: "9876543210" })).status).toBe(400);
    expect((await call({ ...body, facts: Array(16).fill("x") })).status).toBe(400);
  });
});
