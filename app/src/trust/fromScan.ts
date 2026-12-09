// What the screen knows about the current product → one trust request. The care is in the barcode: only the code of
// the user's own pack can ever be "exact"; a product picked from search is the user's confirmation, nothing more.
import type { CurrentProduct } from "@/components/AppState";
import type { IdentityHandoff } from "@/contracts/candidate";
import { sameItem } from "@/products/classify";
import type { TrustRequest } from "./types";

export function trustRequest(scan: CurrentProduct, identity: IdentityHandoff | null, picked: TrustRequest["confirmed"] = null): TrustRequest {
  const p = scan.product;
  const fromDatabase = p.dataSource === "open_food_facts" || p.dataSource === "catalogue";
  const code = p.barcode ?? null;
  const mine = identity?.scannedBarcode && (!code || sameItem(identity.scannedBarcode, code)) ? identity.scannedBarcode : null;
  const barcode = mine ?? (fromDatabase ? null : code);

  let confirmed = picked;
  const chosen = identity?.confirmedBy === "user" ? identity.candidate : null;
  if (!confirmed && chosen && (!code || sameItem(chosen.barcode, code))) confirmed = { source: chosen.source, sourceId: chosen.sourceId, barcode: chosen.barcode };
  if (!confirmed && !mine && fromDatabase) {
    if (p.dataSource === "catalogue" && scan.scanId.startsWith("cat:")) confirmed = { source: "rahasya_catalogue", sourceId: scan.scanId.slice(4), barcode: code };
    else if (p.dataSource === "open_food_facts" && code) confirmed = { source: "open_food_facts", sourceId: code, barcode: code };
  }

  const values = scan.nutrients.filter((n) => n.declaredValue !== null);
  // Long community text is cut to what the route accepts, so it never fails the whole check.
  return {
    barcode,
    name: p.name?.slice(0, 200) ?? null,
    brand: p.brand?.slice(0, 120) ?? null,
    // Open Food Facts has no variant field (ProductInfo.variant holds its pack text).
    variant: p.dataSource === "open_food_facts" ? null : (p.variant?.slice(0, 120) ?? null),
    packText: p.netQty && p.netUnit ? `${p.netQty} ${p.netUnit}` : null,
    current: {
      nutrients: scan.nutrients.slice(0, 40),
      ingredients: scan.ingredients?.slice(0, 4000) ?? null,
      allergenTags: scan.allergenTags?.slice(0, 40).map((x) => x.slice(0, 60)) ?? [],
      retrievedAt: p.retrievedAt ?? null,
      lastModified: p.sourceLastModified ?? null,
      labelConfirmed: !fromDatabase && !!p.name && values.length > 0 && values.every((n) => n.extractionState === "user_confirmed" || n.extractionState === "corrected_by_user"),
    },
    confirmed,
  };
}
