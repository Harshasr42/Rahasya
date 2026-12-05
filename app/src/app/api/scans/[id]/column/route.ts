// POST /api/scans/:id/column — the user picks the per-serving or per-100 g column when they disagree (TC-EX-04).
import { z } from "zod";
import { fail, json, readJson, route } from "@/lib/server";
import { loadScan } from "@/lib/loaders";
import { pickColumn } from "@/nutrition/validate";

const ColumnZ = z.object({ keep: z.enum(["per_serving", "per_100g"]) });

export const POST = route<{ params: Promise<{ id: string }> }>("column", 30, async (req, c, { params }) => {
  const { id } = await params;
  const body = ColumnZ.safeParse(await readJson(req));
  if (!body.success) return fail(400, "bad_request", "Bad request.");
  const scan = await loadScan(c, id);
  if (!scan) return fail(404, "not_found", "Not found.");
  const kept = pickColumn(scan.nutrients, body.data.keep);
  const keptIds = new Set(kept.map((k) => k.id));
  const drop = scan.nutrients.filter((n) => !keptIds.has(n.id)).map((n) => n.id as string);
  if (drop.length) {
    const del = await c.db.from("scan_nutrients").delete().in("id", drop).eq("scan_id", id);
    if (del.error) return fail(500, "db_error", "Could not update.");
  }
  for (const k of kept) {
    const before = scan.nutrients.find((n) => n.id === k.id);
    if (before && before.extractionState !== k.extractionState) {
      const u = await c.db.from("scan_nutrients").update({ extraction_state: k.extractionState }).eq("id", k.id as string).eq("scan_id", id);
      if (u.error) return fail(500, "db_error", "Could not update.");
    }
  }
  const fresh = await loadScan(c, id);
  return json({ status: "ok", scanId: id, product: fresh?.product, nutrients: fresh?.nutrients ?? [] });
});
