// API contracts as Zod schemas — doc 05 §5 (T-03); extraction tool output — doc 12 T-10.
import { z } from "zod";
import { NUTRIENT_IDS } from "@/types/nutrition";

const decimalStr = z.string().trim().regex(/^-?\d+(\.\d+)?$/, "decimal string");
export const BasisZ = z.enum(["per_100g", "per_100ml", "per_serving", "per_pack"]);
export const DeclaredUnitZ = z.enum(["g", "mg", "mcg", "kcal", "kJ"]);
export const QtyUnitZ = z.enum(["g", "ml"]);
export const NutrientIdZ = z.enum(NUTRIENT_IDS);

/** One copy-only text read from the packet (T1). legible:false → the text is dropped, never guessed. */
const PackReadZ = z.object({ text: z.string().max(2000).nullable(), legible: z.boolean() });
export const VegMarkZ = z.enum(["green", "brown", "none", "unreadable"]);

/** Everything on the packet besides the table (T1, PROMPT P2). Optional so P1 outputs still parse. */
export const PackToolOutputZ = z.object({
  ingredients: PackReadZ,
  allergen_statement: PackReadZ,
  may_contain_statement: PackReadZ,
  veg_mark: VegMarkZ,
  claims: z.array(z.object({ text: z.string().max(200), legible: z.boolean() })).max(20),
  best_before: PackReadZ,
  mfg_date: PackReadZ,
});

/** The packet text as stored and shown. A field the model could not read is null and listed in `unreadable`. */
export const PackTextZ = z.object({
  ingredients: z.string().max(2000).nullable(),
  allergenStatement: z.string().max(2000).nullable(),
  mayContainStatement: z.string().max(2000).nullable(),
  vegMark: VegMarkZ.nullable(),
  claims: z.array(z.string().max(200)).max(20),
  bestBefore: z.string().max(2000).nullable(),
  mfgDate: z.string().max(2000).nullable(),
  unreadable: z.array(z.enum(["ingredients", "allergen_statement", "may_contain_statement", "veg_mark", "claims", "best_before", "mfg_date"])),
});
export type PackText = z.infer<typeof PackTextZ>;

/** Claude tool output. image_quality is the FIRST field (doc 03 §4). */
export const ExtractionToolOutputZ = z.object({
  image_quality: z.object({
    nutrition_table_visible: z.boolean(),
    readable: z.boolean(),
    issues: z.array(z.string().max(200)).max(10),
  }),
  product: z.object({
    name: z.string().max(200).nullable(),
    brand: z.string().max(200).nullable(),
    variant: z.string().max(200).nullable(),
    net_qty: decimalStr.nullable(),
    net_unit: QtyUnitZ.nullable(),
    serving_qty: decimalStr.nullable(),
    serving_unit: QtyUnitZ.nullable(),
    pieces_per_serving: decimalStr.nullable(),
    fssai_licence: z.string().max(40).nullable(),
  }),
  fields: z
    .array(
      z.object({
        nutrient_id: NutrientIdZ,
        printed_name: z.string().max(100),
        value: decimalStr.nullable(),
        unit: z.string().max(20).nullable(),
        basis: z.string().max(40).nullable(),
        legible: z.boolean(),
      }),
    )
    .max(60),
  pack: PackToolOutputZ.optional(),
});
export type ExtractionToolOutput = z.infer<typeof ExtractionToolOutputZ>;

export const ProductInfoZ = z.object({
  name: z.string().nullable(),
  brand: z.string().nullable(),
  variant: z.string().nullable(),
  netQty: z.string().nullable(),
  netUnit: QtyUnitZ.nullable(),
  servingQty: z.string().nullable(),
  servingUnit: QtyUnitZ.nullable(),
  piecesPerServing: z.string().nullable(),
  fssaiLicence: z.string().nullable(),
  /** Where the product record came from. Absent on older scans = package photo. */
  dataSource: z.enum(["package_photo", "manual", "open_food_facts", "catalogue", "community", "web", "other_pack", "estimate"]).optional(),
  barcode: z.string().regex(/^\d{8,14}$/).nullable().optional(),
  /** External reference (e.g. OFF product URL) — never a user identifier. */
  sourceRef: z.string().max(300).nullable().optional(),
  /** When RAHASYA actually retrieved the record (ISO). Never set unless a retrieval happened. */
  retrievedAt: z.string().nullable().optional(),
  /** The source's own last-modified time (ISO), e.g. OFF last_modified_t. */
  sourceLastModified: z.string().nullable().optional(),
  category: z.string().max(80).nullable().optional(),
  categoryTags: z.array(z.string().max(120)).max(40).optional(),
});
export type ProductInfo = z.infer<typeof ProductInfoZ>;

export const NutrientCorrectionZ = z.object({
  declaredValue: decimalStr.nullable(),
  declaredUnit: DeclaredUnitZ.nullable(),
  basis: BasisZ.nullable(),
});

export const ConfirmZ = z.object({ nutrientIds: z.array(z.string().uuid()).max(60) });

export const ListAddZ = z.object({
  catalogueProductId: z.string().uuid(),
  note: z.string().max(200).optional(),
});
export const ListDeleteZ = z.object({ id: z.string().uuid() });

export const ProfileCreateZ = z.object({ displayName: z.string().trim().min(1).max(40), isIllustrative: z.boolean().optional() });

export const ConsentZ = z.object({
  profileId: z.string().uuid(),
  scope: z.enum(["family_lens", "share", "log"]),
  action: z.enum(["grant", "withdraw"]),
  /** The adult types their own display name — the owner cannot tick it for them (TC-CON-02). */
  attestation: z.literal(true),
  attestedName: z.string().trim().min(1).max(40),
});

export const TargetZ = z.object({
  profileId: z.string().uuid(),
  nutrientId: NutrientIdZ,
  value: decimalStr,
  unit: z.enum(["g", "mg", "kcal"]),
  timeBasis: z.literal("per_day"),
});

export const ApiErrorZ = z.object({ error: z.object({ code: z.string(), message: z.string() }), requestId: z.string() });

export * from "./entry";
export * from "./candidate";
