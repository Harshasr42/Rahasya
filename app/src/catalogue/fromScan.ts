// A confirmed packet-photo scan → the body for POST /api/catalogue/contribute, or null when it can't be shared.
// Only product facts go in: identity, names and the CONFIRMED per-100 values as printed. Pure and tested.
import { checkBarcode } from "@/products/barcode";
import type { ProductInfo } from "@/contracts";
import type { PackText } from "@/contracts";
import type { NutrientRecord } from "@/types/nutrition";
import { shareableText } from "./contribution";

export function contributionFromScan(product: ProductInfo, nutrients: NutrientRecord[], confirmNow: NutrientRecord[] = [], pack?: PackText): Record<string, unknown> | null {
  if (!product.barcode || checkBarcode(product.barcode).kind !== "gtin") return null;
  if (!product.netQty || (product.netUnit !== "g" && product.netUnit !== "ml")) return null;
  const name = (product.name ?? product.brand ?? "").trim();
  if (!name) return null;
  const values = nutrients
    .filter((n) => n.source === "package_photo" || n.source === "user_correction")
    .filter((n) => confirmNow.includes(n) || n.extractionState === "user_confirmed" || n.extractionState === "corrected_by_user")
    .filter((n) => n.declaredValue !== null && n.declaredUnit && (n.basis === "per_100g" || n.basis === "per_100ml"))
    .map((n) => ({ nutrientId: n.nutrientId, value: n.declaredValue!, unit: n.declaredUnit!, basis: n.basis! }));
  const unique = values.filter((v, i) => values.findIndex((w) => w.nutrientId === v.nutrientId) === i);
  if (!unique.length) return null;
  return {
    barcode: product.barcode,
    pack: `${product.netQty} ${product.netUnit}`,
    name: name.slice(0, 120),
    brand: product.brand?.slice(0, 80) ?? null,
    variant: product.variant?.slice(0, 80) ?? null,
    // An FSSAI licence on the label means the pack is for India; otherwise no market is claimed.
    market: product.fssaiLicence ? "INDIA" : "UNKNOWN",
    preparation: "as_sold",
    categoryTags: [],
    method: "label_photo",
    nutrients: unique,
    ...(pack ? { ingredientsText: shareableText(pack.ingredients), allergenStatement: shareableText(pack.allergenStatement), mayContainStatement: shareableText(pack.mayContainStatement) } : {}),
  };
}
