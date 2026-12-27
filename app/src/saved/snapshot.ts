// What is kept when an alternative is saved: both products, their values, sources and the portion, as they were then.
// Strict: unknown keys are refused, so nothing about a person, a family or health can travel with it.
import { z } from "zod";
import { QtyUnitZ } from "@/contracts";
import { GOALS } from "@/nutrition/alternatives";
import { NutrientZ } from "@/trust/request";

const str = (n: number) => z.string().max(n);
const maybe = (n: number) => z.string().max(n).nullable();

export const SideZ = z.strictObject({
  ref: str(120).min(1),
  name: maybe(200),
  brand: maybe(120),
  variant: maybe(120),
  barcode: z.string().regex(/^\d{8,14}$/).nullable(),
  source: z.enum(["packet", "manual", "rahasya_catalogue", "rahasya_community", "open_food_facts", "web", "other_pack", "estimate"]),
  /** The user checked these values against their own pack. */
  confirmed: z.boolean(),
  retrievedAt: maybe(40),
  lastModified: maybe(40),
  categories: z.array(str(120)).max(40),
  allergens: z.array(str(60)).max(40).nullable(),
  ingredients: maybe(2000),
  nutrients: z.array(NutrientZ).max(14),
});
export type Side = z.infer<typeof SideZ>;

export const SnapshotZ = z.strictObject({
  v: z.literal(1),
  /** Sample data is never saved. */
  sample: z.literal(false),
  goal: z.enum(GOALS),
  portion: z.strictObject({ value: z.string().max(12).regex(/^\d+(\.\d+)?$/), unit: QtyUnitZ }),
  original: SideZ,
  alternative: SideZ.extend({ source: z.enum(["rahasya_catalogue", "open_food_facts"]) }),
});
export type Snapshot = z.infer<typeof SnapshotZ>;

/** The size limit of 0005's snapshot column: octet_length(snapshot::text) <= 32768. */
export const MAX_SNAPSHOT_BYTES = 32768;
/** Bytes as the database counts them: jsonb text puts a space after every ":" and "," and keeps UTF-8 as it is. */
export function snapshotBytes(value: unknown): number {
  const text = (v: unknown): string => {
    if (Array.isArray(v)) return `[${v.map(text).join(", ")}]`;
    if (v && typeof v === "object")
      return `{${Object.entries(v)
        .filter(([, x]) => x !== undefined)
        .map(([k, x]) => `${JSON.stringify(k)}: ${text(x)}`)
        .join(", ")}}`;
    return JSON.stringify(v ?? null);
  };
  return new TextEncoder().encode(text(value)).length;
}

export const FeedbackZ = z.enum(["like", "not_relevant"]);
export type Feedback = z.infer<typeof FeedbackZ>;

export interface SavedItem {
  id: string;
  snapshot: Snapshot;
  /** null = the user only left feedback. */
  savedAt: string | null;
  feedback: Feedback | null;
}

/** The identity of a saved row: one per original, alternative and goal. */
export const rowKey = (s: Snapshot) => ({ original_ref: s.original.ref, alternative_source: s.alternative.source, alternative_ref: s.alternative.ref.slice(0, 80), goal: s.goal });
export const sameRow = (a: Snapshot, b: Snapshot) => JSON.stringify(rowKey(a)) === JSON.stringify(rowKey(b));
