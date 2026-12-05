// POST /api/scans/:id/confirm — explicit user confirmation (doc 05 §5, TC-PROV-02).
// Only rows awaiting confirmation with a value are confirmed; Needs review rows never are (they stay as they are).
import { ConfirmZ } from "@/contracts";
import { fail, json, readJson, route } from "@/lib/server";
import { loadScan } from "@/lib/loaders";

export const POST = route<{ params: Promise<{ id: string }> }>("confirm", 60, async (req, c, { params }) => {
  const { id } = await params;
  const body = ConfirmZ.safeParse(await readJson(req));
  if (!body.success) return fail(400, "bad_request", "Bad request.");
  const scan = await loadScan(c, id);
  if (!scan) return fail(404, "not_found", "Not found.");
  // Field-level confirmation: clear rows can be confirmed while others still need review. Needs-review, unreadable
  // and empty rows are never confirmed here and stay blocked from every calculation (engine isCalculable).
  const ids = body.data.nutrientIds.filter((nid) =>
    scan.nutrients.some((n) => n.id === nid && n.extractionState === "awaiting_confirmation" && n.declaredValue !== null),
  );
  if (ids.length) {
    const upd = await c.db
      .from("scan_nutrients")
      .update({ extraction_state: "user_confirmed", evidence_status: "user_confirmed_against_package" })
      .in("id", ids)
      .eq("scan_id", id)
      .eq("extraction_state", "awaiting_confirmation");
    if (upd.error) return fail(500, "db_error", "Could not confirm.");
  }
  const fresh = await loadScan(c, id);
  return json({ status: "ok", scanId: id, product: fresh?.product, nutrients: fresh?.nutrients ?? [] });
});
