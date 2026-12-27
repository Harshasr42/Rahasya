// Reading a very large .jsonl.gz without saving it. A dropped connection continues from the last byte received; if the
// file on the server changed meanwhile it stops, so two exports are never joined.
import { Readable, pipeline } from "node:stream";
import { createGunzip } from "node:zlib";

type Deps = { fetch?: typeof fetch; sleep?: (ms: number) => Promise<void>; headers?: Record<string, string> };
const STALL_MS = 60_000;
const MAX_FAILURES = 8; // in a row, without receiving anything

export async function* resumableBytes(url: string, deps: Deps = {}): AsyncGenerator<Uint8Array> {
  const doFetch = deps.fetch ?? fetch;
  const sleep = deps.sleep ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
  let from = url;
  let offset = 0;
  let total = 0;
  let etag = "";
  let failures = 0;
  for (;;) {
    const ctrl = new AbortController();
    const guarded = async <T>(p: Promise<T>): Promise<T> => {
      const timer = setTimeout(() => ctrl.abort(new Error("no data for 60 s")), STALL_MS);
      try {
        return await p;
      } finally {
        clearTimeout(timer);
      }
    };
    let problem: unknown;
    let fatal = false;
    try {
      const res = await guarded(doFetch(from, { headers: { ...deps.headers, ...(offset ? { Range: `bytes=${offset}-`, "If-Match": etag } : {}) }, signal: ctrl.signal }));
      const tag = res.headers.get("etag") ?? "";
      if (offset && (res.status === 412 || (res.status === 206 && tag !== etag))) {
        fatal = true;
        throw new Error("the export changed during the download; start again");
      }
      if (res.status !== (offset ? 206 : 200) || !res.body) {
        fatal = res.status < 500 && res.status !== 429;
        throw new Error(`HTTP ${res.status}`);
      }
      if (!offset) {
        etag = tag;
        total = Number(res.headers.get("content-length"));
        from = res.url || url; // continue on the same final address after a redirect
      }
      const reader = res.body.getReader();
      try {
        for (;;) {
          const { done, value } = await guarded(reader.read());
          if (done) break;
          offset += value.length;
          failures = 0;
          yield value;
        }
      } finally {
        void reader.cancel().catch(() => undefined); // stops the download when the caller stops early
      }
      if (!total || offset >= total) return;
      problem = new Error("connection closed early");
    } catch (e) {
      problem = e;
    }
    ctrl.abort();
    if (fatal || ++failures > MAX_FAILURES || (offset && !etag)) throw problem;
    await sleep(Math.min(30_000, 1000 * 2 ** failures));
  }
}

export async function* gunzipLines(bytes: AsyncIterable<Uint8Array>): AsyncGenerator<string> {
  const gz = createGunzip().setEncoding("utf8");
  pipeline(Readable.from(bytes), gz, () => {}); // any error destroys gz, so the loop below throws it
  let rest = "";
  for await (const chunk of gz) {
    const parts = (rest + chunk).split("\n");
    rest = parts.pop()!;
    yield* parts;
  }
  if (rest.trim()) yield rest;
}
