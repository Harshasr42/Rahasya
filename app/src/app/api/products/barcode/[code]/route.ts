// GET /api/products/barcode/:code — curated catalogue by barcode first, then Open Food Facts v3.6 (community data).
// Public (no sign-in): returns only public product data. Failures keep their real meaning: 429 (our/OFF rate limit)
// and 503 (OFF unavailable) are distinct; a failed lookup is never reported as a successful check.
import { fail, json, publicRoute, anonClient } from "@/lib/server";
import { CATALOGUE_SELECT, rowToCatalogue, type CatalogueRow } from "@/lib/catalogueRows";
import { lookupBarcode } from "@/lib/off";
import { validBarcode } from "@/lib/off/lookup";

export const GET = publicRoute<{ params: Promise<{ code: string }> }>("barcode_ip", 30, async (_req, { params }) => {
  const { code } = await params;
  if (!validBarcode(code)) return fail(400, "bad_barcode", "Barcodes have 8 to 14 digits.");

  // 1) RAHASYA's curated catalogue (double-transcribed records) takes priority.
  const db = anonClient();
  if (db) {
    const r = await db.from("catalogue_products").select(CATALOGUE_SELECT).eq("barcode", code);
    if (!r.error && r.data && r.data.length) {
      const products = (r.data as unknown as CatalogueRow[]).map(rowToCatalogue);
      return json({ status: "catalogue", products });
    }
  }

  // 2) Open Food Facts (community data).
  const off = await lookupBarcode(code);
  switch (off.kind) {
    case "ok":
    case "incomplete":
      if (!off.data) return fail(422, "incomplete", "This record has no usable nutrition information.");
      return json({
        status: off.kind,
        reason: off.kind === "incomplete" ? off.reason : null,
        cached: off.cached,
        product: off.data.product,
        nutrients: off.data.nutrients,
        missingEssentials: off.data.missingEssentials,
        countriesTags: off.data.countriesTags,
      });
    case "not_found":
      return fail(404, "not_found", "Product not found.");
    case "rate_limited":
      return fail(429, "rate_limited", "Too many lookups right now.");
    case "service_unavailable":
      return fail(503, "service_unavailable", "Open Food Facts is temporarily unavailable.");
    case "unrecognised_schema":
      return fail(422, "unrecognised", "This record's format can't be read safely.");
    case "not_configured":
      return fail(503, "not_configured", "Barcode lookup is not set up.");
    default:
      return fail(502, "unavailable", "Could not reach the product database.");
  }
});
