// Bill line name → ONE catalogue product, or nothing. Strict on purpose: every word of the bill name must appear in
// the product's brand/name/variant, at least two words are needed, and more than one candidate means "no match"
// (a different flavour or pack is never picked by guess). Open Food Facts is not searched by name (no supported API).
import type { CatalogueProduct } from "@/types/catalogue";

const tokens = (s: string) =>
  s
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^a-z0-9]+/g, " ")
    .trim()
    .split(" ")
    .filter((w) => w.length >= 2);

/** The word sent to the catalogue search (longest word; the full match is decided locally). */
export const searchWord = (billName: string) => tokens(billName).sort((a, b) => b.length - a.length)[0] ?? "";

export function matchByName(billName: string, products: CatalogueProduct[]): CatalogueProduct | null {
  const want = tokens(billName);
  if (want.length < 2) return null;
  const hits = products.filter((p) => {
    const have = new Set(tokens(`${p.brand} ${p.name} ${p.variant}`));
    return want.every((w) => have.has(w));
  });
  return hits.length === 1 ? hits[0] : null;
}
