// /api/share/:token/basket (the data behind the /share/:token page) and the optional WhatsApp auto-send route.
// Supabase and the Graph API are mocked: the routes' own checks are under test.
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
let rows: unknown[] = [];
vi.mock("@supabase/supabase-js", () => ({
  createClient: () => ({
    auth: { getUser: async (tok: string) => (tok === "good-jwt" ? { data: { user: { id: "user-1" } }, error: null } : { data: { user: null }, error: { message: "bad" } }) },
    rpc: async () => ({ data: true, error: null }),
    from: (table: string) => {
      const chain: Record<string, unknown> = {};
      for (const m of ["eq", "is", "select"]) chain[m] = () => chain;
      chain.maybeSingle = () => Promise.resolve(table === "households" ? { data: { id: "hh-1" }, error: null } : { data: rows[0] ?? null, error: null });
      chain.then = (res: (v: unknown) => unknown) => Promise.resolve({ data: [], error: null }).then(res);
      return chain;
    },
  }),
}));
process.env.NEXT_PUBLIC_SUPABASE_URL = "https://example.invalid";
process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = "anon";
process.env.SUPABASE_SERVICE_ROLE_KEY = "service";

const { GET: read } = await import("@/app/api/share/[token]/basket/route");
const { POST: send } = await import("@/app/api/retail/whatsapp-send/route");
const { newToken, hashToken } = await import("@/lib/shareTokens");

const card = {
  store: "Demo",
  facts: [{ id: "f1", kind: "item_amount", item: "Frooti", nutrientId: "total_sugars", value: "30", unit: "g", display: "30 g", qty: 1 }],
  basket: [{ name: "Frooti", qty: 1, cat: "Beverage", ref: null, code: null, ing: null, amounts: { energy: null, protein: null, total_sugars: "30", added_sugars: null, saturated_fat: null, trans_fat: null, sodium: null, fibre: null } }],
};
const get = (token: string) => read(new Request(`http://localhost/api/share/${token}/basket`), { params: Promise.resolve({ token }) });
const post = (body: unknown, auth = "good-jwt") =>
  send(new Request("http://shop.test/api/retail/whatsapp-send", { method: "POST", headers: { "content-type": "application/json", authorization: `Bearer ${auth}` }, body: JSON.stringify(body) }), {});

describe("GET /api/share/:token/basket", () => {
  beforeEach(() => void (rows = []));
  it("malformed and unknown tokens are 404", async () => {
    expect((await get("nope")).status).toBe(404);
    expect((await get(newToken())).status).toBe(404);
  });
  it("a live link returns the card (with basket) and swaps; an expired one is 404", async () => {
    const token = newToken();
    rows = [{ payload: card, expires_at: new Date(Date.now() + 86_400_000).toISOString(), revoked_at: null, token_hash: hashToken(token) }];
    const res = await get(token);
    expect(res.status).toBe(200);
    const body = (await res.json()) as { card: typeof card; swaps: unknown[] };
    expect(body.card.basket).toHaveLength(1);
    expect(body.swaps).toEqual([]);
    rows = [{ payload: card, expires_at: new Date(Date.now() - 1000).toISOString(), revoked_at: null }];
    expect((await get(token)).status).toBe(404);
  });
});

describe("POST /api/retail/whatsapp-send", () => {
  const token = newToken();
  const ok = { to: "98765 43210", token, consent: true };
  beforeEach(() => {
    delete process.env.WHATSAPP_TOKEN;
    delete process.env.WHATSAPP_PHONE_NUMBER_ID;
    vi.restoreAllMocks();
  });
  it("needs a signed-in caller", async () => {
    expect((await post(ok, "forged")).status).toBe(401);
  });
  it("is off (503, nothing sent) without the WhatsApp env", async () => {
    const f = vi.spyOn(globalThis, "fetch");
    const res = await post(ok);
    expect(res.status).toBe(503);
    expect(f).not.toHaveBeenCalled();
  });
  it("refuses without consent, a bad number or a bad token", async () => {
    process.env.WHATSAPP_TOKEN = "t";
    process.env.WHATSAPP_PHONE_NUMBER_ID = "123";
    const f = vi.spyOn(globalThis, "fetch");
    expect((await post({ ...ok, consent: false })).status).toBe(400);
    expect((await post({ ...ok, to: "12345 67890" })).status).toBe(400);
    expect((await post({ ...ok, token: "x" })).status).toBe(400);
    expect(f).not.toHaveBeenCalled();
  });
  it("sends one composed message, logs nothing and never echoes the number", async () => {
    process.env.WHATSAPP_TOKEN = "t";
    process.env.WHATSAPP_PHONE_NUMBER_ID = "123";
    const log = vi.spyOn(console, "log").mockImplementation(() => {});
    const err = vi.spyOn(console, "error").mockImplementation(() => {});
    const f = vi.spyOn(globalThis, "fetch").mockResolvedValue(new Response("{}", { status: 200 }));
    const res = await post(ok);
    expect(res.status).toBe(200);
    const text = await res.text();
    expect(text).not.toMatch(/9876543210|98765/);
    expect(f).toHaveBeenCalledTimes(1);
    const sent = JSON.parse((f.mock.calls[0][1] as RequestInit).body as string) as { to: string; text: { body: string } };
    expect(sent.to).toBe("919876543210");
    expect(sent.text.body).toContain(`http://shop.test/share/${token}`);
    for (const c of [...log.mock.calls, ...err.mock.calls]) expect(JSON.stringify(c)).not.toMatch(/9876543210/);
  });
});
