// Import rows → external_product_cache, never replacing a newer record. Both guards run inside the database: a plain
// "insert if absent", then an update that only matches an older row, so a live lookup in between cannot be overwritten.
import type { SupabaseClient } from "@supabase/supabase-js";
import type { ImportRow } from "./importRow";

const BATCH = 200;
const PARALLEL = 10;
const TABLE = "external_product_cache";

export async function writeRows(db: SupabaseClient, rows: ImportRow[], onBatch: (done: number) => void = () => {}) {
  const totals = { inserted: 0, updated: 0, keptNewer: 0 };
  const check = (error: { code?: string; message: string } | null) => {
    if (error) throw new Error(`database error ${error.code ?? ""}: ${error.message}`);
  };
  for (let i = 0; i < rows.length; i += BATCH) {
    const batch = rows.slice(i, i + BATCH);
    const ins = await db.from(TABLE).upsert(batch, { onConflict: "source,key", ignoreDuplicates: true }).select("key");
    check(ins.error);
    const added = new Set((ins.data ?? []).map((r) => r.key as string));
    totals.inserted += added.size;
    const present = batch.filter((r) => !added.has(r.key));
    for (let j = 0; j < present.length; j += PARALLEL) {
      const done = await Promise.all(
        present.slice(j, j + PARALLEL).map((r) =>
          db
            .from(TABLE)
            .update({ payload: r.payload, api_version: r.api_version, retrieved_at: r.retrieved_at, source_last_modified: r.source_last_modified })
            .eq("source", r.source)
            .eq("key", r.key)
            .lt("retrieved_at", r.retrieved_at)
            .or(r.source_last_modified ? `source_last_modified.is.null,source_last_modified.lte."${r.source_last_modified}"` : "source_last_modified.is.null")
            .select("key"),
        ),
      );
      for (const d of done) {
        check(d.error);
        if (d.data?.length) totals.updated++;
        else totals.keptNewer++;
      }
    }
    onBatch(Math.min(i + BATCH, rows.length));
  }
  return totals;
}
