// GET /api/products/search?q=… | ?id=… — RAHASYA's checked catalogue ONLY (public read). No Open Food Facts call:
// OFF offers no supported full-text search and discourages search-as-you-type (docs/open-food-facts.md).
import { fail, json, publicRoute, anonClient } from "@/lib/server";
import { CATALOGUE_SELECT, rowToCatalogue, type CatalogueRow } from "@/lib/catalogueRows";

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
  // PostgREST `or` filter: strip characters with filter meaning; match brand OR name OR variant.
  const safe = q.replace(/[^\p{L}\p{N} \-&]/gu, " ").replace(/\s+/g, " ").trim();
  if (!safe) return json({ products: [] });
  const pat = `%${safe}%`;
  // Ask for one more than we return: that extra row is the explicit "there are more matches" signal.
  const r = await db.from("catalogue_products").select(CATALOGUE_SELECT).or(`name.ilike.${pat},brand.ilike.${pat},variant.ilike.${pat}`).limit(PAGE + 1);
  if (r.error) return fail(500, "db_error", "Could not search the catalogue.");
  const rows = r.data as unknown as CatalogueRow[];
  return json({ products: rows.slice(0, PAGE).map(rowToCatalogue), hasMore: rows.length > PAGE });
});
