// Boundary validation of a trust request: bounded, typed, nothing about people or health.
import { z } from "zod";
import { BasisZ, DeclaredUnitZ, NutrientIdZ, QtyUnitZ } from "@/contracts";

const dec = z.string().max(30).regex(/^\d+(\.\d+)?$/).nullable();
const text = (n: number) => z.string().trim().max(n).nullable().transform((s) => s || null);
const stamp = z.string().max(40).nullable();

export const NutrientZ = z.object({
  nutrientId: NutrientIdZ,
  printedName: z.string().max(100),
  declaredValue: dec,
  declaredUnit: DeclaredUnitZ.nullable(),
  basis: BasisZ.nullable(),
  servingQty: dec,
  servingUnit: QtyUnitZ.nullable(),
  netQty: dec,
  netUnit: QtyUnitZ.nullable(),
  piecesPerServing: dec,
  pieceWeight: z.object({ value: z.string().max(20), unit: z.literal("g"), origin: z.enum(["declared", "measured_by_team"]) }).nullable(),
  normalised: z.object({ value: z.string().max(30), unit: z.enum(["g", "kcal"]) }).nullable(),
  source: z.enum(["package_photo", "user_correction", "user_entry", "catalogue_double_transcription", "manufacturer", "open_food_facts", "community", "web", "other_pack", "estimate"]),
  extractionState: z.enum(["awaiting_confirmation", "needs_review", "corrected_by_user", "user_confirmed", "not_readable", "not_declared", "external_record"]),
  evidenceStatus: z.enum(["extracted_from_package_photo", "user_confirmed_against_package", "double_transcribed", "manufacturer_corroborated", "lab_tested", "partially_checked", "not_checked", "unavailable", "failed", "not_applicable", "external_community", "community_agreed", "community_single", "community_conflict", "community_admin", "live_decoded", "web_listing", "other_pack", "estimated"]),
  unavailableReason: z.enum(["not_declared", "not_readable", "not_extracted", "not_applicable"]).nullable(),
  productId: z.string().max(80),
  variantId: z.string().max(80),
  capturedAt: z.string().max(40),
  originalExtracted: z.object({ declaredValue: dec, declaredUnit: DeclaredUnitZ.nullable(), basis: BasisZ.nullable() }).optional(),
});

export const TrustRequestZ = z.object({
  barcode: z.string().regex(/^\d{4,14}$/).nullable(),
  name: text(200),
  brand: text(120),
  variant: text(120),
  packText: text(60),
  current: z.object({
    nutrients: z.array(NutrientZ).max(40),
    ingredients: text(4000),
    allergenTags: z.array(z.string().max(60)).max(40),
    retrievedAt: stamp,
    lastModified: stamp,
    labelConfirmed: z.boolean(),
  }),
  confirmed: z
    .object({ source: z.enum(["rahasya_catalogue", "rahasya_community", "open_food_facts", "off_search"]), sourceId: z.string().min(1).max(80), barcode: z.string().regex(/^\d{8,14}$/).nullable() })
    .nullable(),
});
