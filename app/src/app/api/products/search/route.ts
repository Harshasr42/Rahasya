// GET /api/products/search?q=… | ?id=… — RAHASYA's checked catalogue ONLY (public read). No Open Food Facts call here:
// OFF offers no supported free-text search on the product API and discourages search-as-you-type. Wider search is a
// separate, explicit user action (/api/products/search/external).
// A barcode-shaped query is not name-searched: the client is told to use the shared barcode discovery.
// Matching and ranking are deterministic and live in src/products/search.ts; the database only narrows the rows.
import { fail, json, publicRoute, anonClient } from "@/lib/server";
import { CATALOGUE_SELECT, rowToCatalogue, type CatalogueRow } from "@/lib/catalogueRows";
import { dbTerms, parseQuery, rankProducts } from "@/products/search";

const PAGE = 30;
/** Rows fetched per narrowing term; reaching it means the database had more (reported as hasMore, never hidden). */
const NARROW = 200;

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
  const terms = dbTerms(parsed);
  if (!parsed.tokens.length || !terms.length) return json({ products: [], hasMore: false, needsName: true });

  // One narrowing query per term (PostgREST `or` with the characters that carry filter meaning removed); a row must
  // appear for every term. The final, exact matching happens locally.
  const sets = await Promise.all(
    terms.map((term) => {
      const pat = `%${term.replace(/[^\p{L}\p{M}\p{N}]/gu, "")}%`;
      return db.from("catalogue_products").select(CATALOGUE_SELECT).or(`name.ilike.${pat},brand.ilike.${pat},variant.ilike.${pat}`).limit(NARROW + 1);
    }),
  );
  if (sets.some((s) => s.error)) return fail(500, "db_error", "Could not search the catalogue.");
  const truncated = sets.some((s) => (s.data?.length ?? 0) > NARROW);
  const rows = new Map<string, CatalogueRow>();
  const counts = new Map<string, number>();
  for (const s of sets) for (const r of (s.data ?? []) as unknown as CatalogueRow[]) {
    rows.set(r.id, r);
    counts.set(r.id, (counts.get(r.id) ?? 0) + 1);
  }
  const candidates = [...rows.values()].filter((r) => counts.get(r.id) === terms.length).map(rowToCatalogue);
  const ranked = rankProducts(candidates, parsed);
  return json({
    products: ranked.slice(0, PAGE).map((r) => r.product),
    // The explicit "more" signal: more ranked matches than shown, or the database itself had more rows than it returned.
    hasMore: ranked.length > PAGE || truncated,
    matches: ranked.slice(0, PAGE).map((r) => ({ id: r.product.id, quality: r.quality, pack: r.pack })),
    packRequested: parsed.packText,
  });
});
