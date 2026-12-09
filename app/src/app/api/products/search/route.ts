// GET /api/products/search?q=… | ?id=… — RAHASYA's checked catalogue ONLY (public read). No Open Food Facts call here:
// OFF offers no supported free-text search on the product API and discourages search-as-you-type. Wider search is a
// separate, explicit user action (/api/products/search/external).
// A barcode-shaped query is not name-searched: the client is told to use the shared barcode discovery.
// Matching and ranking are deterministic and live in src/products/search.ts; the database only narrows the rows.
import { fail, json, publicRoute, anonClient, serviceClient } from "@/lib/server";
import { pickKey, tieBreak } from "@/products/searchPicks";
import { CATALOGUE_SELECT, rowToCatalogue, type CatalogueRow } from "@/lib/catalogueRows";
import { queryCatalogue } from "@/products/catalogueSearch";
import { dbTerms, parseQuery } from "@/products/search";

const PAGE = 30;

/** Pick counts of the last 90 days for these results (0007; empty when not applied or unreadable: never an error). */
async function pickCounts(keys: string[]): Promise<Map<string, number>> {
  const out = new Map<string, number>();
  const svc = serviceClient();
  if (!svc || !keys.length) return out;
  const since = new Date(Date.now() - 90 * 86_400_000).toISOString().slice(0, 10);
  const r = await svc.from("search_picks").select("terms,result_key,count").in("result_key", keys).gte("day", since).limit(1000);
  if (r.error) return out;
  for (const row of r.data as { terms: string; result_key: string; count: number }[]) out.set(`${row.terms}|${row.result_key}`, (out.get(`${row.terms}|${row.result_key}`) ?? 0) + row.count);
  return out;
}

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
  const { truncated } = found;
  const ranked = tieBreak(found.ranked, q, await pickCounts(found.ranked.slice(0, PAGE * 2).map((r) => pickKey(r.product.id))));
  return json({
    products: ranked.slice(0, PAGE).map((r) => r.product),
    // The explicit "more" signal: more ranked matches than shown, or the database itself had more rows than it returned.
    hasMore: ranked.length > PAGE || truncated,
    matches: ranked.slice(0, PAGE).map((r) => ({ id: r.product.id, quality: r.quality, pack: r.pack })),
    packRequested: parsed.packText,
  });
});
