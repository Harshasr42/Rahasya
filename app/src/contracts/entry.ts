// The unified product-ENTRY contract: how a product entered RAHASYA (barcode, label photo or search) and the evidence
// of that input. It carries NO product identity, nutrient values or confidence: identifying the product is the next
// stage's job. Image bytes are never part of it (photos are referenced by `localRef` into src/lib/photoSession.ts).
import { z } from "zod";
import { checkBarcode } from "@/products/barcode";

const Base = { entryId: z.uuid(), capturedAt: z.iso.datetime() };

/** Whitespace-collapsed, NFC, trimmed, at most 60 characters. Idempotent. */
export function normalizeQuery(q: string): string {
  return q.normalize("NFC").replace(/\s+/g, " ").trim().slice(0, 60).trim();
}

export const BarcodeEntryZ = z
  .object({
    method: z.literal("barcode"),
    ...Base,
    code: z.string().regex(/^\d{4,14}$/),
    source: z.enum(["camera", "typed"]),
    /** The detector's own label; null iff typed. */
    detectedFormat: z.string().max(20).nullable(),
    /** null iff typed. */
    reader: z.enum(["native", "zxing"]).nullable(),
    check: z.enum(["gtin", "store_internal"]),
    symbology: z.enum(["ean13", "ean8", "upca", "upce", "gtin14"]).nullable(),
  })
  .superRefine((e, ctx) => {
    const c = checkBarcode(e.code); // the single source of truth: the schema re-derives, it never trusts the fields
    if (c.kind !== e.check) ctx.addIssue({ code: "custom", path: ["check"], message: `checkBarcode says ${c.kind}` });
    const sym = c.kind === "gtin" ? c.symbology : null;
    if (sym !== e.symbology) ctx.addIssue({ code: "custom", path: ["symbology"], message: "symbology does not match the code" });
    const typed = e.source === "typed";
    if (typed !== (e.reader === null) || typed !== (e.detectedFormat === null)) ctx.addIssue({ code: "custom", path: ["source"], message: "reader and format are present only for a camera scan" });
    if (!typed && c.kind !== "gtin") ctx.addIssue({ code: "custom", path: ["check"], message: "the camera accepts GTINs only" });
  });

export const PhotoSlotZ = z.enum(["nutrition", "front", "ingredients"]);
export const PhotoWarningZ = z.enum(["blur", "dark", "glare", "resolution"]);
const PhotoImageZ = z
  .object({
    slot: PhotoSlotZ,
    /** Key into the in-memory photo session. Never a URL, never bytes. */
    localRef: z.string().min(1).max(64),
    original: z.object({ type: z.string().max(40), bytes: z.number().int().positive().max(25 * 1024 * 1024) }),
    prepared: z.object({
      type: z.literal("image/jpeg"),
      bytes: z.number().int().positive().max(5 * 1024 * 1024),
      width: z.number().int().positive().max(1568),
      height: z.number().int().positive().max(1568),
    }),
    qualityVersion: z.literal("QUALITY_V1"),
    warnings: z.array(PhotoWarningZ),
    userAcceptedWarnings: z.boolean(),
  })
  .refine((i) => !i.userAcceptedWarnings || i.warnings.length > 0, { path: ["userAcceptedWarnings"], message: "there is no warning to accept" });

export const PhotoEntryZ = z
  .object({
    method: z.literal("photo"),
    ...Base,
    linkedBarcode: z.string().regex(/^\d{4,14}$/).nullable(),
    images: z
      .array(PhotoImageZ)
      .min(1)
      .max(3)
      .refine((a) => new Set(a.map((i) => i.slot)).size === a.length, "duplicate photo slot")
      .refine((a) => new Set(a.map((i) => i.localRef)).size === a.length, "duplicate image reference")
      .refine((a) => a.some((i) => i.slot === "nutrition"), "nutrition photo required"),
  })
  .refine((e) => e.linkedBarcode === null || ["gtin", "store_internal"].includes(checkBarcode(e.linkedBarcode).kind), { path: ["linkedBarcode"], message: "linked barcode is not valid" });

/** A COMMITTED search: it exists only once the user picked an actual result. Typing alone creates no entry. */
export const SearchEntryZ = z
  .object({
    method: z.literal("search"),
    ...Base,
    query: z.string().min(2).max(60),
    selectedCatalogueId: z.uuid(),
    /** Results on screen when the user picked (at least the one they picked). */
    resultCount: z.number().int().min(1).max(30),
    hasMore: z.boolean(),
    /** Sample catalogue (fixture mode) rather than the live one. */
    sample: z.boolean(),
  })
  .refine((e) => e.query === normalizeQuery(e.query), { path: ["query"], message: "query is not normalised" });

export const ProductEntryZ = z.discriminatedUnion("method", [BarcodeEntryZ, PhotoEntryZ, SearchEntryZ]);
export type ProductEntry = z.infer<typeof ProductEntryZ>;
export type BarcodeEntry = z.infer<typeof BarcodeEntryZ>;
export type PhotoEntry = z.infer<typeof PhotoEntryZ>;
export type SearchEntry = z.infer<typeof SearchEntryZ>;
export type PhotoImageMeta = z.infer<typeof PhotoImageZ>;

interface Stamp {
  entryId?: string;
  capturedAt?: string;
}
const stamp = (s?: Stamp) => ({ entryId: s?.entryId ?? crypto.randomUUID(), capturedAt: s?.capturedAt ?? new Date().toISOString() });

/** Built from checkBarcode(); null for anything that is not an acceptable barcode (never a "success" for bad input). */
export function buildBarcodeEntry(raw: string, source: "camera" | "typed", detection?: { format: string; reader: "native" | "zxing" }, s?: Stamp): BarcodeEntry | null {
  const c = checkBarcode(raw);
  if (c.kind !== "gtin" && c.kind !== "store_internal") return null;
  const parsed = BarcodeEntryZ.safeParse({
    method: "barcode",
    ...stamp(s),
    code: c.code,
    source,
    detectedFormat: source === "camera" ? (detection?.format.slice(0, 20) ?? null) : null,
    reader: source === "camera" ? (detection?.reader ?? null) : null,
    check: c.kind,
    symbology: c.kind === "gtin" ? c.symbology : null,
  });
  return parsed.success ? parsed.data : null;
}

export function buildPhotoEntry(images: PhotoImageMeta[], linkedBarcode: string | null, s?: Stamp): PhotoEntry | null {
  const parsed = PhotoEntryZ.safeParse({ method: "photo", ...stamp(s), linkedBarcode, images });
  return parsed.success ? parsed.data : null;
}

/** null unless `picked` was really one of `results` (the schema cannot know that, so the builder enforces it). */
export function buildSearchEntry(
  query: string,
  results: { id: string }[],
  picked: { id: string },
  opts: { hasMore: boolean; sample: boolean },
  s?: Stamp,
): SearchEntry | null {
  if (!results.some((r) => r.id === picked.id)) return null;
  const parsed = SearchEntryZ.safeParse({
    method: "search",
    ...stamp(s),
    query: normalizeQuery(query),
    selectedCatalogueId: picked.id,
    resultCount: Math.min(results.length, 30),
    hasMore: opts.hasMore,
    sample: opts.sample,
  });
  return parsed.success ? parsed.data : null;
}
