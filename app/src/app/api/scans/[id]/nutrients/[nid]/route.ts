// PATCH /api/scans/:id/nutrients/:nid — user correction (doc 05 §5, TC-EX-06, TC-PROV-02, TC-SEC-03).
import { NutrientCorrectionZ } from "@/contracts";
import { fail, json, readJson, route } from "@/lib/server";
import { loadScan } from "@/lib/loaders";
import { UNIT_WHITELIST } from "@/nutrition/validate";

export const PATCH = route<{ params: Promise<{ id: string; nid: string }> }>("nutrient_patch", 60, async (req, c, { params }) => {
  const { id, nid } = await params;
  const body = NutrientCorrectionZ.safeParse(await readJson(req));
  if (!body.success) return fail(400, "bad_request", "Please check the value.");
  const scan = await loadScan(c, id); // RLS: another household's scan is invisible → 404
  const row = scan?.nutrients.find((n) => n.id === nid);
  if (!scan || !row) return fail(404, "not_found", "Not found.");
  const v = body.data;
  if (v.declaredValue !== null) {
    if (!v.declaredUnit || !UNIT_WHITELIST[row.nutrientId].includes(v.declaredUnit) || !v.basis)
      return fail(400, "bad_request", "Choose a unit and basis that match the packet.");
    if (v.declaredValue.startsWith("-")) return fail(400, "bad_request", "Values can't be negative.");
  }
  const keepOriginal = row.originalExtracted === undefined;
  const upd = await c.db
    .from("scan_nutrients")
    .update({
      declared_value: v.declaredValue,
      declared_unit: v.declaredValue === null ? null : v.declaredUnit,
      basis: v.basis,
      source: row.source === "user_entry" ? "user_entry" : "user_correction",
      extraction_state: "corrected_by_user",
      evidence_status: "user_confirmed_against_package",
      unavailable_reason: v.declaredValue === null ? (row.unavailableReason ?? "not_declared") : null,
      ...(keepOriginal ? { original_value: row.declaredValue, original_unit: row.declaredUnit, original_basis: row.basis } : {}),
    })
    .eq("id", nid)
    .eq("scan_id", id)
    .select("id");
  if (upd.error || !upd.data?.length) return fail(404, "not_found", "Not found.");
  const fresh = await loadScan(c, id);
  return json({ status: "ok", nutrient: fresh?.nutrients.find((n) => n.id === nid) });
});
