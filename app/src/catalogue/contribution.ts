// Contribution input → a validated shared-identity row (Phase A2). Pure and tested. The shared identity is built here,
// on the server, never taken from names:
// - a valid canonical GTIN (checkBarcode(...).kind === "gtin"; store-internal codes are refused), stored as 14 digits;
// - a known, usable pack: one unit's size parsed with parsePack, > 0, in g or ml (multi-packs are refused);
// - a normalised variant key: normalizeText(variant), or "" when there is none.
// Only product facts are accepted: any other field (a photo, a user, household or member id) refuses the request, and
// label text that looks like a contact detail, a link or image data is refused too.
// If any part is missing the request is refused and nothing is written. Values use the existing inputRules limits.
import Decimal from "decimal.js";
import { z } from "zod";
import { implausible, nameInput } from "@/lib/inputRules";
import { checkBarcode } from "@/products/barcode";
import { canonicalGtin, normalizeText, parsePack } from "@/products/normalise";
import { NUTRIENT_IDS } from "@/types/nutrition";
import type { ContribNutrient, IdentityKey, LabelTexts } from "./consensus";

const Name = (max: number) =>
  z
    .string()
    .max(max * 2)
    .transform((v) => nameInput(v, max).trim())
    .pipe(z.string().min(1));
const OptName = (max: number) => z.string().max(max * 2).nullable().optional().transform((v) => (v ? nameInput(v, max).trim() || null : null));

const NOT_LABEL_TEXT = /@|https?:|www\.|data:|base64|\d(?:[\s-]?\d){9,}/i;
/** Label text that may be shared, tidied; null when there is none or it holds more than product words (an e-mail, a link,
 *  a phone or licence number, image data). Used by the sender too, so such text is left out before it leaves the phone. */
export function shareableText(raw: string | null | undefined): string | null {
  const t = (raw ?? "").normalize("NFC").replace(/[\u0000-\u001f\u007f<>]/g, " ").replace(/\s+/g, " ").trim();
  return t && t.length <= 2000 && !NOT_LABEL_TEXT.test(t) ? t : null;
}
const LabelTextZ = z
  .string()
  .max(4000)
  .nullable()
  .optional()
  .refine((v) => !v?.trim() || shareableText(v) !== null, "not label text")
  .transform((v) => shareableText(v));

const NutrientZ = z
  .object({
    nutrientId: z.enum(NUTRIENT_IDS),
    value: z.string().regex(/^\d{1,6}(\.\d{1,3})?$/),
    unit: z.enum(["g", "mg", "mcg", "kcal", "kJ"]),
    basis: z.enum(["per_100g", "per_100ml"]),
  })
  .strict()
  .refine((n) => (n.nutrientId === "energy") === (n.unit === "kcal" || n.unit === "kJ"), "unit does not fit the nutrient")
  .refine((n) => !implausible(n.value, n.unit, n.basis), "implausible value");

export const ContributionInZ = z
  .object({
    barcode: z.string().max(20),
    pack: z.string().max(30),
    name: Name(120),
    brand: OptName(80),
    variant: OptName(80),
    market: z.enum(["INDIA", "OTHER", "UNKNOWN"]),
    preparation: z.enum(["as_sold", "prepared"]),
    categoryTags: z.array(z.string().regex(/^[a-z]{2}:[a-z0-9-]{1,60}$/)).max(20).default([]),
    method: z.enum(["label_photo", "typed"]),
    nutrients: z.array(NutrientZ).min(1).max(20),
    ingredientsText: LabelTextZ,
    allergenStatement: LabelTextZ,
    mayContainStatement: LabelTextZ,
  })
  .strict()
  .refine((c) => new Set(c.nutrients.map((n) => n.nutrientId)).size === c.nutrients.length, "one value per nutrient");

export interface ContributionRow extends LabelTexts {
  key: IdentityKey;
  name: string;
  brand: string | null;
  variant: string | null;
  categoryTags: string[];
  method: "label_photo" | "typed";
  nutrients: ContribNutrient[];
}

export type ContributionCheck = { ok: true; row: ContributionRow } | { ok: false; reason: "invalid" | "barcode" | "pack" };

export function validateContribution(raw: unknown): ContributionCheck {
  const r = ContributionInZ.safeParse(raw);
  if (!r.success) return { ok: false, reason: "invalid" };
  const c = r.data;
  const bc = checkBarcode(c.barcode);
  const gtin = bc.kind === "gtin" ? canonicalGtin(bc.code) : null;
  if (!gtin) return { ok: false, reason: "barcode" };
  const pack = parsePack(c.pack);
  if (!pack.qty || !pack.unit || pack.count || !new Decimal(pack.qty).gt(0)) return { ok: false, reason: "pack" };
  return {
    ok: true,
    row: {
      key: { barcode: gtin, packQty: new Decimal(pack.qty).toString(), packUnit: pack.unit, variantKey: normalizeText(c.variant).slice(0, 80), market: c.market, preparation: c.preparation },
      name: c.name,
      brand: c.brand,
      variant: c.variant,
      categoryTags: [...new Set(c.categoryTags)],
      method: c.method,
      nutrients: c.nutrients,
      ingredientsText: c.ingredientsText,
      allergenStatement: c.allergenStatement,
      mayContainStatement: c.mayContainStatement,
    },
  };
}
