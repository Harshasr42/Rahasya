// The resolver's contract: one product's nutrition per 100 g or 100 ml, where each value came from and what is missing.
// The payload is a VIEW for decisions and for the API. The records as printed (NutrientRecord) stay the source of every
// calculation, so nothing is rounded or converted twice. Drinks stay per 100 ml: 100 g would need their density.
import { z } from "zod";
import { canonicalGtin } from "@/products/normalise";
import type { NutrientId } from "@/types/nutrition";

/** Best first: a value is filled from a later origin only when every earlier one lacks it (./merger.ts). */
export const ORIGINS = ["your_packet", "catalogue", "matched_people", "one_person", "open_food_facts", "web", "other_pack", "estimate"] as const;
export type Origin = (typeof ORIGINS)[number];
export const SourceLayerZ = z.union([z.literal(1), z.literal(2), z.literal(3), z.literal(4), z.literal(5)]);
export type SourceLayer = z.infer<typeof SourceLayerZ>;

/** `verified` is an internal value: no screen may show that word (src/copy.test.ts). It reads "Matched by 2 people". */
export const ConfidenceBadgeZ = z.enum(["verified", "live_decoded", "estimated"]);
export type ConfidenceBadge = z.infer<typeof ConfidenceBadgeZ>;
export const BADGE: Record<Origin, ConfidenceBadge> = {
  your_packet: "live_decoded",
  catalogue: "verified",
  matched_people: "verified",
  one_person: "live_decoded",
  open_food_facts: "live_decoded",
  web: "live_decoded",
  other_pack: "estimated", // real label values, but another pack's
  estimate: "estimated",
};

export const NUTRITION_FIELDS = ["energy_kcal", "protein_g", "carbs_g", "total_sugar_g", "added_sugar_g", "fat_g", "saturated_fat_g", "sodium_mg", "fiber_g", "trans_fat_g", "cholesterol_mg"] as const;
export type NutritionField = (typeof NUTRITION_FIELDS)[number];
/** Salt has no field: sodium is never worked out from it. */
export const FIELD_OF: Record<NutrientId, NutritionField | null> = {
  energy: "energy_kcal",
  protein: "protein_g",
  carbohydrate: "carbs_g",
  total_sugars: "total_sugar_g",
  added_sugars: "added_sugar_g",
  total_fat: "fat_g",
  saturated_fat: "saturated_fat_g",
  sodium: "sodium_mg",
  fibre: "fiber_g",
  trans_fat: "trans_fat_g",
  cholesterol: "cholesterol_mg",
  salt: null,
};

const text = (max: number) => z.string().trim().min(1).max(max).nullable();
/** null = not known, never 0. No upper limit here: an impossible value is flagged by ./validator.ts, not a crash. */
const amount = z.number().finite().min(0).nullable();

export const ProductNutritionPayloadZ = z.strictObject({
  barcode: z.string().regex(/^\d{4,14}$/).nullable(),
  gs1_prefix: z.string().regex(/^\d{7}$/).nullable(),
  brand: text(120),
  product_name: text(200),
  category: text(120),
  fssai_number: text(40).optional(),

  basis: z.enum(["per_100g", "per_100ml"]).nullable(),
  energy_kcal: amount,
  protein_g: amount,
  carbs_g: amount,
  total_sugar_g: amount,
  added_sugar_g: amount,
  fat_g: amount,
  saturated_fat_g: amount,
  sodium_mg: amount,
  fiber_g: amount.optional(),
  trans_fat_g: amount.optional(),
  cholesterol_mg: amount.optional(),
  /** Estimates only: how far the value could be off. */
  ranges: z.partialRecord(z.enum(NUTRITION_FIELDS), z.strictObject({ low: z.number().min(0), high: z.number().min(0) })).optional(),
  serving_size_g: z.number().positive().finite().optional(),
  serving_label: z.string().max(40).optional(),

  ingredients_raw: z.string().trim().min(1).nullable(),
  ingredients_list: z.array(z.string()),
  additives_ins: z.array(z.string()),
  /** Allergen groups named by ANY source. An empty list never means "free of allergens": see `allergens_checked`. */
  allergens: z.array(z.string()),
  allergens_may_contain: z.array(z.string()),
  /** False when no trusted ingredient list for this very product exists: nothing may then read as "nothing found". */
  allergens_checked: z.boolean(),
  flags: z.array(z.enum(["palm_oil", "hidden_sugars", "ultra_processed_markers"])),

  confidence_badge: ConfidenceBadgeZ,
  source_layer: SourceLayerZ,
  field_sources: z.partialRecord(z.enum([...NUTRITION_FIELDS, "ingredients_raw"]), z.strictObject({ layer: SourceLayerZ, origin: z.enum(ORIGINS) })),
  /** Different people whose label photos gave the same values; 1 = not matched yet. A repeated scan never adds to it. */
  scan_count: z.number().int().min(1),
  is_locked: z.boolean(),
});
export type ProductNutritionPayload = z.infer<typeof ProductNutritionPayloadZ>;

export const REQUIRED_FIELDS = ["energy_kcal", "protein_g", "carbs_g", "total_sugar_g", "added_sugar_g", "fat_g", "saturated_fat_g", "sodium_mg", "ingredients_raw"] as const;
export type RequiredField = (typeof REQUIRED_FIELDS)[number];
/** FSSAI (Labelling and Display) Regulations 2020, reg. 5(3)(b): saturated fat is declared only above 0.5 % total fat. */
const LOW_FAT_G = 0.5;

/** Fields worth asking for. What a correct label may leave out, or what cannot be above zero, is not "missing". */
export function getMissingRequiredFields(p: Pick<ProductNutritionPayload, RequiredField>): RequiredField[] {
  return REQUIRED_FIELDS.filter((f) => {
    if (p[f] !== null) return false;
    if (f === "saturated_fat_g") return p.fat_g === null || p.fat_g > LOW_FAT_G;
    if (f === "added_sugar_g") return p.total_sugar_g !== 0;
    return true;
  });
}

const MAIN_FIELDS: readonly RequiredField[] = ["energy_kcal", "total_sugar_g", "sodium_mg", "saturated_fat_g", "protein_g"]; // = ESSENTIALS
/** main: the five nutrients shown first are known, so the product opens at once and the rest is offered as a photo. */
export type Coverage = "complete" | "main" | "partial" | "none";
export function coverage(p: ProductNutritionPayload): Coverage {
  if (NUTRITION_FIELDS.every((f) => p[f] == null)) return "none";
  const missing = getMissingRequiredFields(p);
  return !missing.length ? "complete" : MAIN_FIELDS.some((f) => missing.includes(f)) ? "partial" : "main";
}

/** First 7 digits of the 13-digit code: "maybe the same company", never "the same product" (one company, many brands).
 *  null for EAN-8 and in-store codes, which carry no company number. */
export function gs1Prefix(barcode: string | null | undefined): string | null {
  const gtin = barcode ? canonicalGtin(barcode) : null;
  return gtin && !gtin.startsWith("000000") ? gtin.slice(1, 8) : null;
}
