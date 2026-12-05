// POST /api/scans — manual entry after repeated failure (doc 02 §2, TC-IQ-09). Values saved with source user_entry.
import { z } from "zod";
import { DeclaredUnitZ, BasisZ, NutrientIdZ, ProductInfoZ } from "@/contracts";
import { fail, json, readJson, route } from "@/lib/server";
import { NUT_COLS, recordToRow, rowToRecord, SCAN_COLS, type ScanNutrientRow, type ScanRow } from "@/lib/scanRows";
import { validateRecords } from "@/nutrition/validate";
import type { NutrientRecord } from "@/types/nutrition";

const ManualZ = z.object({
  product: ProductInfoZ,
  nutrients: z
    .array(
      z.object({
        nutrientId: NutrientIdZ,
        printedName: z.string().trim().min(1).max(100),
        declaredValue: z.string().trim().regex(/^\d+(\.\d+)?$/),
        declaredUnit: DeclaredUnitZ,
        basis: BasisZ,
      }),
    )
    .min(1)
    .max(40),
});

export const POST = route("scans", 30, async (req, c) => {
  const body = ManualZ.safeParse(await readJson(req));
  if (!body.success) return fail(400, "bad_request", "Please check the values you entered.");
  const p = body.data.product;
  const scan = await c.db
    .from("scans")
    .insert({
      household_id: c.householdId,
      product_name: p.name,
      brand: p.brand,
      variant: p.variant,
      net_qty: p.netQty,
      net_unit: p.netUnit,
      serving_qty: p.servingQty,
      serving_unit: p.servingUnit,
      pieces_per_serving: p.piecesPerServing,
      fssai_licence: p.fssaiLicence,
      model_id: null,
      prompt_version: "manual",
    })
    .select(SCAN_COLS)
    .single();
  if (scan.error || !scan.data) return fail(500, "db_error", "Could not save.");
  const s = scan.data as unknown as ScanRow;
  const records: NutrientRecord[] = body.data.nutrients.map((n) => ({
    ...n,
    servingQty: p.servingQty,
    servingUnit: p.servingUnit,
    netQty: p.netQty,
    netUnit: p.netUnit,
    piecesPerServing: p.piecesPerServing,
    pieceWeight: null,
    normalised: null,
    source: "user_entry",
    extractionState: "user_confirmed",
    evidenceStatus: "user_confirmed_against_package",
    unavailableReason: null,
    productId: s.id,
    variantId: s.id,
    capturedAt: s.created_at,
  }));
  const checked = validateRecords(records).records;
  const ins = await c.db.from("scan_nutrients").insert(checked.map((r) => recordToRow(r, s.id))).select(NUT_COLS);
  if (ins.error) return fail(500, "db_error", "Could not save.");
  return json({ status: "ok", scanId: s.id, product: p, nutrients: (ins.data as unknown as ScanNutrientRow[]).map((n) => rowToRecord(n, s)) });
});
