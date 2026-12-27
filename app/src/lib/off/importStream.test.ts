import { gzipSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import { gunzipLines, resumableBytes } from "./importStream";

const text = Array.from({ length: 3000 }, (_, i) => JSON.stringify({ i, t: `ಹಾಲು-${Math.sin(i)}` })).join("\n");
const file = gzipSync(text);

/** A server that sends `perCall` bytes, then drops the connection. */
function server(perCall: number, opts: { etag?: (call: number) => string; status?: (call: number) => number | undefined } = {}) {
  const calls: Record<string, string>[] = [];
  const fetch = (async (_u: string, init: { headers: Record<string, string> }) => {
    calls.push(init.headers);
    const forced = opts.status?.(calls.length);
    if (forced) return new Response(null, { status: forced });
    const from = Number(/bytes=(\d+)-/.exec(init.headers.Range ?? "")?.[1] ?? 0);
    const part = file.subarray(from, from + perCall);
    let sent = false;
    const body = new ReadableStream({
      pull(c) {
        if (!sent) return (sent = true), c.enqueue(new Uint8Array(part));
        if (from + part.length < file.length) c.error(new Error("connection reset"));
        else c.close();
      },
    }, { highWaterMark: 0 });
    return new Response(body, { status: from ? 206 : 200, headers: { etag: opts.etag?.(calls.length) ?? '"a"', "content-length": String(file.length - from) } });
  }) as unknown as typeof globalThis.fetch;
  return { fetch, calls };
}
const read = async (fetch: typeof globalThis.fetch) => {
  const out: string[] = [];
  for await (const l of gunzipLines(resumableBytes("https://x.example/f.gz", { fetch, sleep: async () => {} }))) out.push(l);
  return out.join("\n");
};

describe("resumable download", () => {
  it("a dropped connection continues at the right byte; every line arrives once and intact", async () => {
    const s = server(10_000);
    expect(await read(s.fetch)).toBe(text);
    expect(s.calls.length).toBeGreaterThan(2);
    expect(s.calls[1]).toMatchObject({ Range: "bytes=10000-", "If-Match": '"a"' });
  });
  it("a busy server is retried", async () => {
    expect(await read(server(1e9, { status: (c) => (c < 3 ? 503 : undefined) }).fetch)).toBe(text);
  });
  it("the file changed midway → stops, never joins two exports", async () => {
    await expect(read(server(10_000, { etag: (c) => `"${c}"` }).fetch)).rejects.toThrow(/changed/);
    await expect(read(server(10_000, { status: (c) => (c === 2 ? 412 : undefined) }).fetch)).rejects.toThrow(/changed/);
  });
  it("gives up after repeated failures, and at once on a refusal", async () => {
    await expect(read(server(1, { status: () => 500 }).fetch)).rejects.toThrow(/500/);
    const s = server(1, { status: () => 404 });
    await expect(read(s.fetch)).rejects.toThrow(/404/);
    expect(s.calls).toHaveLength(1);
  });
});
