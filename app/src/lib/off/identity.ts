// Open Food Facts → ProductCandidate (IDENTITY ONLY). Deliberately independent of the nutrition mapper: a record whose
// nutrition cannot be mapped (unrecognised schema, no packaging nutrition) is still a known product. The returned code
// is checked against the requested one; pack size is kept apart from variant (OFF has no variant field, so none is made up).
import { z } from "zod";
import { ProductCandidateZ, type ProductCandidate } from "@/contracts/candidate";
import { marketOf } from "@/nutrition/identity";
import { cleanBrand, parsePack, sameGtin } from "@/products/normalise";

const str = z.string().optional().nullable();
export const OffIdentityEnvelopeZ = z.object({
  product: z.object({
    code: z.string().regex(/^\d{8,14}$/),
    product_name: str,
    brands: str,
    quantity: str,
    product_quantity: z.union([z.number(), z.string()]).optional().nullable(),
    product_quantity_unit: str,
    countries_tags: z.array(z.string()).optional().nullable(),
    categories_tags: z.array(z.string()).optional().nullable(),
    image_front_small_url: str,
  }),
});

export type OffIdentity = { kind: "ok"; candidate: ProductCandidate } | { kind: "code_mismatch"; returned: string } | { kind: "unreadable" };

const clean = (s: string | null | undefined, max: number) => {
  const t = s?.replace(/\s+/g, " ").trim();
  return t ? t.slice(0, max) : null;
};

export function mapOffIdentity(body: unknown, requested: string, retrievedAt: string | null): OffIdentity {
  const env = OffIdentityEnvelopeZ.safeParse(body);
  if (!env.success) return { kind: "unreadable" };
  const p = env.data.product;
  if (!sameGtin(p.code, requested)) return { kind: "code_mismatch", returned: p.code };
  const structured = p.product_quantity != null && p.product_quantity_unit ? parsePack(`${p.product_quantity}${p.product_quantity_unit}`) : null;
  const pack = structured?.qty ? structured : parsePack(p.quantity);
  const countries = (p.countries_tags ?? []).filter((t) => t.length <= 60).slice(0, 60);
  const parsed = ProductCandidateZ.safeParse({
    source: "open_food_facts",
    sourceId: p.code,
    sourceUrl: `https://world.openfoodfacts.org/product/${p.code}`,
    retrievedAt,
    barcode: p.code,
    brand: clean(cleanBrand(p.brands), 120),
    name: clean(p.product_name, 200),
    variant: null,
    packQty: pack.qty,
    packUnit: pack.unit,
    packCount: pack.count,
    packText: clean(p.quantity, 60),
    manufacturer: null,
    market: marketOf(countries),
    countriesTags: countries,
    categoryTags: (p.categories_tags ?? []).filter((t) => t.length <= 80).slice(0, 60),
    // An unexpected host fails the schema; drop only the image, never the whole identity.
    imageUrl: ProductCandidateZ.shape.imageUrl.safeParse(p.image_front_small_url ?? null).success ? (p.image_front_small_url ?? null) : null,
    isSample: false,
    evidence: "community",
  });
  return parsed.success ? { kind: "ok", candidate: parsed.data } : { kind: "unreadable" };
}
