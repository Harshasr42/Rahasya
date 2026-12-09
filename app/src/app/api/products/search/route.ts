// GET /api/products/search?q=… | ?id=… — RAHASYA's checked catalogue ONLY (public read). No Open Food Facts call here:
// OFF offers no supported free-text search on the product API and discourages search-as-you-type. Wider search is a
// separate, explicit user action (/api/products/search/external).
// A barcode-shaped query is not name-searched: the client is told to use the shared barcode discovery.
// Matching and ranking are deterministic and live in src/products/search.ts; the database only narrows the rows.
import { fail, json, publicRoute, anonClient } from "@/lib/server";
import { CATALOGUE_SELECT, rowToCatalogue, type CatalogueRow } from "@/lib/catalogueRows";
import { queryCatalogue } from "@/products/catalogueSearch";
import { dbTerms, parseQuery } from "@/products/search";

const PAGE = 30;

export const GET = publicRoute("search_ip", 60, async (req) => {
  const url = new URL(req.url);
  const id = url.searchParams.get("id");
  const q = (url.searchParams.get("q") ?? "").trim();
  const db = anonClient();
  if (!db) return fail(503, "not_configured", "The catalogue is not configured.");
  if (id) {
    if (!/^[0-9a-f-]{36}$/i.test(id)) return fail(400, "bad_request", "Bad request.");
    const r = await db.from("catalogue_products").select(CATALOGUE_SELECT).eq("id", id).maybeSingle();
    if (r.error) return fail(500, "db_error", "Could not load the catalogue.");
    if (!r.data) return fail(404, "not_found", "Not found.");
    return json({ products: [rowToCatalogue(r.data as unknown as CatalogueRow)] });
  }
  if (q.length < 2 || q.length > 60) return fail(400, "bad_request", "Type at least 2 characters.");
  const parsed = parseQuery(q);
  if (parsed.kind === "empty") return fail(400, "bad_request", "Type at least 2 characters.");
  if (parsed.kind === "barcode") return json({ products: [], hasMore: false, barcode: parsed.code });
  if (parsed.kind === "bad_barcode") return json({ products: [], hasMore: false, badBarcode: parsed.reason });
  if (!parsed.tokens.length || !dbTerms(parsed).length) return json({ products: [], hasMore: false, needsName: true });
  const found = await queryCatalogue(db, parsed);
  if (found.kind === "error") return fail(500, "db_error", "Could not search the catalogue.");
  const { ranked, truncated } = found;
  return json({
    products: ranked.slice(0, PAGE).map((r) => r.product),
    // The explicit "more" signal: more ranked matches than shown, or the database itself had more rows than it returned.
    hasMore: ranked.length > PAGE || truncated,
    matches: ranked.slice(0, PAGE).map((r) => ({ id: r.product.id, quality: r.quality, pack: r.pack })),
    packRequested: parsed.packText,
  });
});
