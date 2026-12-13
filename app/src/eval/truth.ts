// T5 gold set: what a person read off each real packet (testdata/labels/truth.json). Checked with zod before any
// scoring or paid run. It lists only what is PRINTED: a nutrient row that is not in `nutrients` is not on the label.
import { z } from "zod";
import { BasisZ, DeclaredUnitZ, NutrientIdZ } from "@/contracts";
import { ALLERGEN_TERMS } from "@/data/refs/dietTerms";

const AllergenIdZ = z.string().refine((k) => Object.hasOwn(ALLERGEN_TERMS, k), "unknown allergen group (see src/data/refs/dietTerms.ts)");

export const TruthPacketZ = z.object({
  /** Also the folder name: testdata/labels/<id>/{nutrition,ingredients,front}.{jpg,png}. */
  id: z.string().regex(/^[a-z0-9][a-z0-9-]{0,59}$/),
  /** Every printed table row, one per column, exactly as printed. */
  nutrients: z
    .array(z.object({ nutrient_id: NutrientIdZ, basis: BasisZ, value: z.string().regex(/^\d+(\.\d+)?$/), unit: DeclaredUnitZ }))
    .max(60),
  /** Allergen groups a careful reader finds in the ingredient list / "Contains" statement, and in "may contain". */
  allergens: z.object({ present: z.array(AllergenIdZ), may_contain: z.array(AllergenIdZ) }),
  veg_mark: z.enum(["green", "brown", "none"]),
  claims: z.array(z.string().min(1).max(200)).max(20),
  notes: z.string().max(500).optional(),
});
export type TruthPacket = z.infer<typeof TruthPacketZ>;

export const TruthFileZ = z
  .object({ version: z.literal(1), packets: z.array(TruthPacketZ).max(100) })
  .refine((f) => new Set(f.packets.map((p) => p.id)).size === f.packets.length, "packet ids must be unique")
  .refine(
    (f) => f.packets.every((p) => new Set(p.nutrients.map((n) => `${n.nutrient_id}|${n.basis}|${n.unit}`)).size === p.nutrients.length),
    "a nutrient row is listed twice for the same column and unit",
  );
export type TruthFile = z.infer<typeof TruthFileZ>;
