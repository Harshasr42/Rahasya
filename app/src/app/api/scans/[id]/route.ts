// GET /api/scans/:id — reload a scan (TC-EX-06). RLS + explicit household scope → 404 for other households.
import { fail, json, route } from "@/lib/server";
import { loadScan } from "@/lib/loaders";

export const GET = route<{ params: Promise<{ id: string }> }>("scans_read", 60, async (_req, c, { params }) => {
  const { id } = await params;
  const s = await loadScan(c, id);
  if (!s) return fail(404, "not_found", "Not found.");
  return json({ status: "ok", scanId: s.scan.id, product: s.product, nutrients: s.nutrients, ...(s.pack ? { pack: s.pack } : {}) });
});
