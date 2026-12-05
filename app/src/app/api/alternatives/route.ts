// POST /api/alternatives — doc 04 §3 (T-31). Candidates come only from the catalogue table (TC-ALT-10).
import { z } from "zod";
import { QtyUnitZ } from "@/contracts";
import { fail, json, readJson, route } from "@/lib/server";
import { loadCatalogue, loadScan } from "@/lib/loaders";
import { findAlternatives, GOALS } from "@/nutrition/alternatives";

const AltZ = z.object({
  scanId: z.string().uuid(),
  category: z.string().trim().min(1).max(60),
  goal: z.enum(GOALS),
  portion: z.object({ value: z.string().regex(/^\d+(\.\d+)?$/), unit: QtyUnitZ }),
  scannedBarcode: z.string().regex(/^\d{8,14}$/).optional(),
  allergenRestriction: z.string().max(60).optional(),
});

export const POST = route("alternatives", 30, async (req, c) => {
  const body = AltZ.safeParse(await readJson(req));
  if (!body.success) return fail(400, "bad_request", "Bad request.");
  const scan = await loadScan(c, body.data.scanId);
  if (!scan) return fail(404, "not_found", "Not found.");
  const catalogue = await loadCatalogue(c);
  if (!catalogue) return fail(500, "db_error", "Could not load the catalogue.");
  const result = findAlternatives({
    original: {
      id: scan.scan.id,
      name: scan.product.name,
      brand: scan.product.brand,
      variant: scan.product.variant,
      category: body.data.category,
      nutrients: scan.nutrients,
    },
    catalogue,
    goal: body.data.goal,
    portion: body.data.portion,
    scannedBarcode: body.data.scannedBarcode ?? null,
    allergenRestriction: body.data.allergenRestriction ?? null,
  });
  return json(result);
});
