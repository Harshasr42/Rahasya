// Sends real supabase-js requests to a small in-memory table that honours the filters actually sent.
import { createClient } from "@supabase/supabase-js";
import { describe, expect, it } from "vitest";
import found from "../__fixtures__/off-v3.6-product-found.json";
import { importRow, type ImportRow } from "./importRow";
import { writeRows } from "./importWrite";

const base = importRow(found.body.product, "2026-12-26T00:00:00.000Z");
if (base.kind !== "row") throw new Error("fixture");
const row = (key: string): ImportRow => ({ ...(base as { row: ImportRow }).row, key });
const old = (key: string, retrieved_at: string, source_last_modified: string | null = null) => ({ ...row(key), payload: "old" as unknown, retrieved_at, source_last_modified });

function table(rows: ReturnType<typeof old>[], fail = false) {
  const t = new Map(rows.map((r) => [r.key, r as Record<string, unknown>]));
  const methods: string[] = [];
  const fetch = (async (input: string | URL, init: RequestInit) => {
    if (fail) return new Response(JSON.stringify({ code: "42501", message: "denied" }), { status: 403 });
    const u = new URL(String(input));
    const body = JSON.parse(String(init.body));
    methods.push(init.method!);
    if (init.method === "POST") {
      expect(new Headers(init.headers).get("prefer")).toContain("resolution=ignore-duplicates");
      expect(u.searchParams.get("on_conflict")).toBe("source,key");
      const fresh = (body as ImportRow[]).filter((r) => !t.has(r.key));
      for (const r of fresh) t.set(r.key, r);
      return new Response(JSON.stringify(fresh.map((r) => ({ key: r.key }))), { status: 201 });
    }
    const key = u.searchParams.get("key")!.replace("eq.", "");
    const before = u.searchParams.get("retrieved_at")!.replace("lt.", "");
    const lte = /lte\."([^"]+)"/.exec(u.searchParams.get("or")!)?.[1];
    const cur = t.get(key)!;
    const slm = cur.source_last_modified as string | null;
    const match = u.searchParams.get("source") === "eq.open_food_facts" && String(cur.retrieved_at) < before && (slm === null || (!!lte && slm <= lte));
    if (match) t.set(key, { ...cur, ...body });
    return new Response(JSON.stringify(match ? [{ key }] : []), { status: 200 });
  }) as unknown as typeof globalThis.fetch;
  return { t, methods, db: createClient("https://x.example", "k", { auth: { persistSession: false }, global: { fetch } }) };
}

describe("writing import rows", () => {
  it("inserts new, updates older, and never replaces a newer record", async () => {
    const { t, db } = table([
      old("20000001", "2026-10-01T00:00:00.000Z"),
      old("20000002", "2026-12-26T09:00:00.000Z"),
      old("20000003", "2026-12-26T00:00:00.000Z"),
      old("20000004", "2026-10-01T00:00:00.000Z", "2099-01-01T00:00:00.000Z"),
    ]);
    const r = await writeRows(db, ["20000000", "20000001", "20000002", "20000003", "20000004"].map(row));
    expect(r).toEqual({ inserted: 1, updated: 1, keptNewer: 3 });
    expect(t.get("20000000")!.payload).toMatchObject({ licence: "ODbL-1.0" });
    expect(t.get("20000001")!.payload).toMatchObject({ kind: "ok" });
    for (const k of ["20000002", "20000003", "20000004"]) expect(t.get(k)!.payload).toBe("old");
  });
  it("running it twice changes nothing the second time", async () => {
    const { db } = table([]);
    await writeRows(db, [row("20000000")]);
    expect(await writeRows(db, [row("20000000")])).toEqual({ inserted: 0, updated: 0, keptNewer: 1 });
  });
  it("a database error stops the write and is reported", async () => {
    await expect(writeRows(table([], true).db, [row("20000000")])).rejects.toThrow(/42501/);
  });
});
