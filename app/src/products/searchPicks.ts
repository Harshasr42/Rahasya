// Search learning, minimised (Phase A4). Pure and tested.
// - What is stored: only the query words that ALSO occur in the picked product's brand / name / variant (sorted, ≤ 5),
//   per result key and day, as a count. Any other text the user typed is dropped before storage. No user, IP or session.
// - How it is used: only as a tie-break inside a run of results with the same pack and match-quality tier; it never
//   lifts a weaker match above a stronger one.
import { tokens } from "./normalise";
import type { Ranked } from "./search";

export const MAX_PICK_TERMS = 5;

/** Query words that also appear in the product: the only words ever stored. */
export function pickTerms(query: string, product: { brand: string | null; name: string | null; variant: string | null }): string[] {
  const have = new Set(tokens(`${product.brand ?? ""} ${product.name ?? ""} ${product.variant ?? ""}`));
  return [...new Set(tokens(query))]
    .filter((w) => have.has(w) && [...w].length <= 30)
    .sort()
    .slice(0, MAX_PICK_TERMS);
}
export const pickKey = (id: string) => `cat:${id}`;

/** Reorders only within runs of equal (pack, quality), by pick count for this query's own terms; stable otherwise. */
export function tieBreak(ranked: Ranked[], query: string, counts: Map<string, number>): Ranked[] {
  const countFor = (r: Ranked) => counts.get(`${pickTerms(query, r.product).join(" ")}|${pickKey(r.product.id)}`) ?? 0;
  const out: Ranked[] = [];
  let run: Ranked[] = [];
  const flush = () => {
    out.push(...run.map((r, i) => ({ r, i, n: countFor(r) })).sort((a, b) => b.n - a.n || a.i - b.i).map((x) => x.r));
    run = [];
  };
  for (const r of ranked) {
    if (run.length && (run[0].pack !== r.pack || run[0].quality !== r.quality)) flush();
    run.push(r);
  }
  flush();
  return out;
}
