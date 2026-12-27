// A resolver answer → the product the screens show. A record of this very barcode keeps its own id (off: / cat: / com:),
// so Recents, Saved and the trust line work as before. "res:<barcode>" can be looked up again; "local:<uuid>" (from a
// photo of a pack front, an ingredient list or food) can only be reopened from its saved copy.
import { ESSENTIALS } from "@/nutrition/essentials";
import { matchProduct } from "@/lib/match";
import { checkBarcode } from "@/products/barcode";
import { asProduct, entryToCurrent, type BarcodeView, type Current } from "@/lib/productView";
import type { PackText, ProductInfo } from "@/contracts";
import type { NutrientRecord } from "@/types/nutrition";
import type { Origin, RequiredField } from "./schema";
import type { ProductView } from "./view";

const DATA_SOURCE: Record<Origin, NonNullable<ProductInfo["dataSource"]>> = {
  your_packet: "package_photo", catalogue: "catalogue", matched_people: "community", one_person: "community",
  open_food_facts: "open_food_facts", web: "web", other_pack: "other_pack", estimate: "estimate",
};
const EMPTY: ProductInfo = { name: null, brand: null, variant: null, netQty: null, netUnit: null, servingQty: null, servingUnit: null, piecesPerServing: null, fssaiLicence: null };
const known = <T extends object>(o: T) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== null && v !== undefined && v !== "")) as Partial<T>;
const gtin = (code: string | null) => (code && checkBarcode(code).kind !== "invalid" && /^\d{8,14}$/.test(code) ? code : null);
const localId = () => `local:${crypto.randomUUID()}`;

export interface Extras {
  code: string | null;
  missing: RequiredField[];
  retry?: boolean;
  /** Read from the pack front, or the food the user picked. */
  name?: { brand?: string | null; name?: string | null; flavour?: string | null } | null;
  portions?: [number, number, number];
  /** false: found from a photo, so the barcode alone would not find it again. */
  again?: boolean;
}

export function resolvedToCurrent(v: ProductView, found: BarcodeView | null, x: Extras): Current {
  const dataSource = v.origin ? DATA_SOURCE[v.origin] : "package_photo";
  const exact = found?.k === "identified" && found.identity.verdict === "exact" ? found.identity.groups[0].members.flatMap((i) => entryToCurrent(found.entries[i])?.current ?? []) : [];
  const lead = found ? asProduct(found)?.current : undefined;
  const own = [...(lead ? [lead] : []), ...exact].find((c) => c.product.dataSource === dataSource) ?? null;
  const facts = known({ name: x.name?.name, brand: x.name?.brand, variant: x.name?.flavour });
  const product: ProductInfo = own
    ? { ...own.product, ...known({ ...v.product, ...known(own.product) }) }
    : { ...EMPTY, ...known(v.product), ...facts, dataSource, barcode: gtin(x.code), retrievedAt: v.nutrients[0]?.capturedAt ?? null };
  const scanId = own ? own.scanId : x.again === false || !gtin(x.code) ? localId() : `res:${x.code}`;
  return {
    ...(own ?? {}),
    scanId,
    product,
    nutrients: v.nutrients,
    ingredients: v.ingredients,
    allergenTags: v.warn.allergenTags,
    tracesTags: v.warn.tracesTags,
    missingEssentials: ESSENTIALS.filter((id) => !v.nutrients.some((n) => n.nutrientId === id && n.declaredValue !== null)),
    finding: { warn: v.warn, clears: v.clears, estimated: v.estimated, fromPack: v.fromPack, links: v.links, missing: x.missing, retry: !!x.retry, ...(x.portions ? { portions: x.portions } : {}) },
  };
}

/** A label photo that was read. `reference`: the database record it is being checked against, if any. */
export function labelToCurrent(p: { scanId: string; product: ProductInfo; nutrients: NutrientRecord[]; pack?: PackText; basisFixed?: boolean }, code: string | null, reference: Pick<Current, "scanId" | "product"> | null = null): Current {
  const seen = { barcode: code, ...p.product };
  return {
    scanId: p.scanId,
    product: { ...p.product, barcode: p.product.barcode ?? code },
    nutrients: p.nutrients,
    // The packet's own ingredient list and statements feed the allergen, diet and label checks.
    ...(p.pack ? { pack: p.pack, ingredients: p.pack.ingredients } : {}),
    ...(p.basisFixed ? { basisFixed: true } : {}),
    // From a barcode the databases did not know: say so (the values stay the packet's own).
    ...(reference ? { match: matchProduct(seen, { id: reference.scanId, ...reference.product }, true) } : code && checkBarcode(code).kind === "gtin" ? { match: matchProduct(seen, null, true) } : {}),
  };
}
