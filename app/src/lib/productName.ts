// The ONE rule for "what is this product called" and "where do its values come from". Every screen labels a product
// through here. A name that exists is never replaced by a "not in record" placeholder, and another product is never
// substituted. Pure (the user's own name is passed in); `useResolvedProduct` is the hook wrapper.
import type { ProductInfo } from "@/contracts";
import { t } from "@/lib/i18n";
import { displayName } from "@/lib/productView";
import { getUserName, useUserName } from "@/products/userNames";

export type NameSource = "record" | "ocr" | "user" | "none";
export type ValuesSource = "photo" | "manual" | "open_food_facts" | "catalogue" | "community" | "web" | "other_pack" | "estimate";

export interface ResolvedProduct {
  /** Heading text. Never empty, undefined or a raw key. */
  label: string;
  name: string | null;
  brand: string | null;
  variant: string | null;
  nameSource: NameSource;
  valuesSource: ValuesSource;
}

type Named = Pick<ProductInfo, "name" | "brand" | "variant"> & { dataSource?: ProductInfo["dataSource"] };

export function resolveProduct(p: Named, userName?: string | null): ResolvedProduct {
  const src = p.dataSource ?? "package_photo";
  const valuesSource: ValuesSource = src === "package_photo" ? "photo" : src;
  const fromRecord = displayName(p.brand, p.name);
  const user = userName?.trim() || "";
  const nameSource: NameSource = fromRecord ? (src === "open_food_facts" || src === "catalogue" || src === "community" || src === "web" || src === "other_pack" ? "record" : "ocr") : user ? "user" : "none";
  const text = fromRecord || user;
  const fallback = t(src === "open_food_facts" ? "product.nameUnknown" : "scan.productNotOnPhoto");
  return {
    label: text || fallback,
    name: p.name?.trim() || (user && !fromRecord ? user : null),
    brand: p.brand?.trim() || null,
    variant: p.variant?.trim() || null,
    nameSource,
    valuesSource,
  };
}

/** For non-React code and lists: reads the device-local user name for the barcode. */
export const labelOf = (p: ProductInfo): string => resolveProduct(p, getUserName(p.barcode)).label;

/** The name if anything is known (record, OCR or the user's own), else "" — for callers with their own fallback. */
export const knownLabel = (p: ProductInfo): string => {
  const r = resolveProduct(p, getUserName(p.barcode));
  return r.nameSource === "none" ? "" : r.label;
};

export function useResolvedProduct(p: ProductInfo | null | undefined): ResolvedProduct | null {
  const userName = useUserName(p?.barcode);
  return p ? resolveProduct(p, userName) : null;
}
