// The Gemini adapter against a stubbed network: no request leaves the machine and no paid call is made.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
import { extractLabelGemini } from "./gemini";

const output = {
  image_quality: { nutrition_table_visible: true, readable: true, issues: [] },
  product: { name: "Millet Cereal", brand: null, variant: null, net_qty: null, net_unit: null, serving_qty: "30", serving_unit: "g", pieces_per_serving: null, fssai_licence: null },
  fields: [{ nutrient_id: "protein", printed_name: "Protein", value: "11.4", unit: "g", basis: "per_100g", legible: true }],
};
const reply = (body: unknown, status = 200) => new Response(typeof body === "string" ? body : JSON.stringify(body), { status });
const answer = (text: string, extra: object = {}) => reply({ candidates: [{ content: { parts: [{ text }] }, ...extra }] });
const fetchMock = vi.fn<typeof fetch>();
const run = () => extractLabelGemini(new Uint8Array([1, 2, 3]), "image/jpeg");

beforeEach(() => {
  vi.stubEnv("GEMINI_API_KEY", "test-key");
  vi.stubEnv("GEMINI_MODEL", "model-a, model-b");
  vi.stubGlobal("fetch", fetchMock.mockReset());
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("extractLabelGemini (network stubbed)", () => {
  it("sends the image with the key in a header, never in the URL, and returns the parsed values", async () => {
    fetchMock.mockResolvedValue(answer(JSON.stringify(output)));
    expect(await run()).toEqual({ ok: true, output, model: "model-a" });
    const [url, init] = fetchMock.mock.calls[0];
    expect(String(url)).toMatch(/models\/model-a:generateContent$/);
    expect((init?.headers as Record<string, string>)["x-goog-api-key"]).toBe("test-key");
    expect(JSON.parse(String(init?.body)).contents[0].parts[0].inline_data).toEqual({ mime_type: "image/jpeg", data: "AQID" });
  });
  it("moves to the next model on overload", async () => {
    fetchMock.mockResolvedValueOnce(reply({}, 503)).mockResolvedValueOnce(answer(JSON.stringify(output)));
    expect(await run()).toMatchObject({ ok: true, model: "model-b" });
  });
  it.each([
    ["invalid_output", () => answer("not json")],
    ["invalid_output", () => answer(JSON.stringify({ fields: "x" }))],
    ["invalid_output", () => reply("<html>")],
    ["refusal", () => answer("", { finishReason: "SAFETY" })],
    ["no_tool_call", () => answer("")],
  ])("reports %s and does not retry", async (reason, make) => {
    fetchMock.mockImplementation(async () => make());
    expect(await run()).toEqual({ ok: false, reason });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
  it("reports a timeout after trying every model twice", async () => {
    fetchMock.mockRejectedValue(Object.assign(new Error("slow"), { name: "TimeoutError" }));
    expect(await run()).toEqual({ ok: false, reason: "timeout" });
    expect(fetchMock).toHaveBeenCalledTimes(4);
  });
});
