// The ONE catalogue name query (search route and Trust Engine). The database only narrows the rows; matching and
// ranking stay in ./search.ts.
import type { SupabaseClient } from "@supabase/supabase-js";
import { CATALOGUE_SELECT, rowToCatalogue, type CatalogueRow } from "@/lib/catalogueRows";
import { dbTerms, rankProducts, type ParsedQuery, type Ranked } from "./search";

/** Rows fetched per narrowing term; reaching it means the database had more (reported, never hidden). */
const NARROW = 200;

export async function queryCatalogue(db: SupabaseClient, parsed: Extract<ParsedQuery, { kind: "text" }>): Promise<{ kind: "ok"; ranked: Ranked[]; truncated: boolean } | { kind: "error" }> {
  const terms = dbTerms(parsed);
  if (!parsed.tokens.length || !terms.length) return { kind: "ok", ranked: [], truncated: false };
  // One narrowing query per term (PostgREST `or` with the characters that carry filter meaning removed); a row must
  // appear for every term.
  const sets = await Promise.all(
    terms.map((term) => {
      const pat = `%${term.replace(/[^\p{L}\p{M}\p{N}]/gu, "")}%`;
      return db.from("catalogue_products").select(CATALOGUE_SELECT).or(`name.ilike.${pat},brand.ilike.${pat},variant.ilike.${pat}`).limit(NARROW + 1);
    }),
  );
  if (sets.some((s) => s.error)) return { kind: "error" };
  const rows = new Map<string, CatalogueRow>();
  const counts = new Map<string, number>();
  for (const s of sets)
    for (const r of (s.data ?? []) as unknown as CatalogueRow[]) {
      rows.set(r.id, r);
      counts.set(r.id, (counts.get(r.id) ?? 0) + 1);
    }
  const candidates = [...rows.values()].filter((r) => counts.get(r.id) === terms.length).map(rowToCatalogue);
  return { kind: "ok", ranked: rankProducts(candidates, parsed), truncated: sets.some((s) => (s.data?.length ?? 0) > NARROW) };
}
