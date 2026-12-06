// GET /api/products/barcode/:code — multi-source discovery (src/products/productDiscovery.ts): the curated catalogue
// and Open Food Facts are asked in parallel, each with its own timeout, then alternate representations of the same
// GTIN. Public (no sign-in): public product data only. A failed source is never reported as "not found": 404 means
// every source answered and none has this exact product; 429/503 keep their own meaning.
import { fail, json, publicRoute, anonClient } from "@/lib/server";
import { CATALOGUE_SELECT, rowToCatalogue, type CatalogueRow } from "@/lib/catalogueRows";
import { lookupBarcode } from "@/lib/off";
import type { BarcodeLookup } from "@/lib/off/lookup";
import { checkBarcode } from "@/products/barcode";
import { discoverByBarcode, type SourceAdapter } from "@/products/productDiscovery";
import type { CatalogueProduct } from "@/types/catalogue";

type Payload = { k: "catalogue"; products: CatalogueProduct[] } | { k: "off"; off: Extract<BarcodeLookup, { kind: "ok" | "incomplete" | "unrecognised_schema" }> };

const catalogue: SourceAdapter<Payload> = {
  id: "rahasya_catalogue",
  priority: 0,
  accepts: "gtin",
  async lookup(code) {
    const db = anonClient();
    if (!db) return { kind: "not_configured" };
    const r = await db.from("catalogue_products").select(CATALOGUE_SELECT).eq("barcode", code);
    if (r.error) return { kind: "unavailable" };
    if (!r.data?.length) return { kind: "not_found" };
    return { kind: "found", payload: { k: "catalogue", products: (r.data as unknown as CatalogueRow[]).map(rowToCatalogue) }, sourceRef: null, retrievedAt: null, cached: false };
  },
};

const openFoodFacts: SourceAdapter<Payload> = {
  id: "open_food_facts",
  priority: 1,
  accepts: "gtin",
  async lookup(code) {
    const off = await lookupBarcode(code);
    switch (off.kind) {
      case "ok":
      case "incomplete":
        return { kind: "found", payload: { k: "off", off }, sourceRef: off.data?.product.sourceRef ?? null, retrievedAt: off.data?.product.retrievedAt ?? null, cached: off.cached };
      case "unrecognised_schema":
        return { kind: "found", payload: { k: "off", off }, sourceRef: null, retrievedAt: null, cached: false };
      case "not_found":
        return { kind: "not_found" };
      case "rate_limited":
        return { kind: "rate_limited" };
      case "not_configured":
        return { kind: "not_configured" };
      default:
        return { kind: "unavailable" };
    }
  },
};

export const GET = publicRoute<{ params: Promise<{ code: string }> }>("barcode_ip", 30, async (_req, { params }) => {
  const { code } = await params;
  const d = await discoverByBarcode(code, [catalogue, openFoodFacts]);
  if (d.kind === "bad_barcode") return fail(400, "bad_barcode", "Check the barcode digits.");
  const discovery = (x: typeof d) => ({
    match: x.match,
    scannedCode: x.scannedCode,
    matchedCode: x.kind === "found" ? x.matchedCode : null,
    storeInternal: checkBarcode(x.scannedCode).kind === "store_internal",
    attempts: x.attempts.map((a) => ({ source: a.source, status: a.status })),
  });
  if (d.kind === "unavailable") {
    const body = { error: d.rateLimited ? { code: "rate_limited", message: "Too many lookups right now." } : { code: "service_unavailable", message: "A product database did not answer." }, discovery: discovery(d) };
    return json(body, d.rateLimited ? 429 : 503);
  }
  if (d.kind === "none") return json({ error: { code: "not_found", message: "No exact match." }, discovery: discovery(d) }, 404);

  const p = d.payload;
  if (p.k === "catalogue") return json({ status: "catalogue", products: p.products, discovery: discovery(d) });
  const off = p.off;
  if (off.kind === "unrecognised_schema") return fail(422, "unrecognised", "This record's format can't be read safely.");
  if (!off.data) return fail(422, "incomplete", "This record has no usable nutrition information.");
  return json({
    status: off.kind,
    reason: off.kind === "incomplete" ? off.reason : null,
    cached: off.cached,
    product: off.data.product,
    nutrients: off.data.nutrients,
    missingEssentials: off.data.missingEssentials,
    countriesTags: off.data.countriesTags,
    ingredients: off.data.ingredients,
    allergenTags: off.data.allergenTags ?? [],
    tracesTags: off.data.tracesTags ?? [],
    discovery: discovery(d),
  });
});
