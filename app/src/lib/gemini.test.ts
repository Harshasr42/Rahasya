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
const run = () => extractLabelGemini([{ slot: "nutrition", bytes: new Uint8Array([1, 2, 3]), type: "image/jpeg" }]);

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
    const parts = JSON.parse(String(init?.body)).contents[0].parts;
    expect(parts[0].text).toBe("Photo: nutrition table");
    expect(parts[1].inline_data).toEqual({ mime_type: "image/jpeg", data: "AQID" });
  });
  it("sends up to three named photos in one call and parses the packet text (T1)", async () => {
    const read = (text: string | null, legible = true) => ({ text, legible });
    const pack = { ingredients: read("Wheat flour, sugar"), allergen_statement: read("Contains wheat"), may_contain_statement: read(null), veg_mark: "green", claims: [{ text: "Low fat", legible: true }], best_before: read(null, false), mfg_date: read(null) };
    fetchMock.mockResolvedValue(answer(JSON.stringify({ ...output, pack })));
    const r = await extractLabelGemini([
      { slot: "nutrition", bytes: new Uint8Array([1]), type: "image/jpeg" },
      { slot: "ingredients", bytes: new Uint8Array([2]), type: "image/jpeg" },
      { slot: "front", bytes: new Uint8Array([3]), type: "image/png" },
    ]);
    expect(r).toMatchObject({ ok: true, output: { pack } });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const texts = JSON.parse(String(fetchMock.mock.calls[0][1]?.body)).contents[0].parts.flatMap((p: { text?: string }) => (p.text ? [p.text] : []));
    expect(texts).toEqual(["Photo: nutrition table", "Photo: ingredients side", "Photo: front of pack", "Transcribe this packet."]);
  });
  it("a second read (T4) names only the rows to re-check, by nutrient id", async () => {
    fetchMock.mockResolvedValue(answer(JSON.stringify(output)));
    await extractLabelGemini([{ slot: "nutrition", bytes: new Uint8Array([1]), type: "image/jpeg" }], ["sodium", "energy"]);
    const parts = JSON.parse(String(fetchMock.mock.calls[0][1]?.body)).contents[0].parts;
    expect(parts.at(-1).text).toMatch(/^Second read\. .*: sodium, energy\./);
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
