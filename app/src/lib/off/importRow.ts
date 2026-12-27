// One raw row of the Open Food Facts bulk export (untrusted) → one external_product_cache row. Pure. The mapping rules
// are the live lookup's own (readOffBody). The export keeps each product in the schema it was last saved in and only the
// live API converts old ones, so rows in another schema are rejected here, never converted or guessed.
import { marketOf } from "@/nutrition/identity";
import { readOffBody, validBarcode, type Cacheable } from "./lookup";
import { OFF_API_VERSION, SUPPORTED_SCHEMA_VERSIONS } from "./mapper";

/** Exactly the columns of migration 0003. The licence travels inside the payload: its own column needs 0007. */
export type ImportRow = {
  source: "open_food_facts";
  key: string;
  payload: Cacheable & { licence: "ODbL-1.0" };
  api_version: string;
  /** Date of the DATA (the export), never of the import. */
  retrieved_at: string;
  source_last_modified: string | null;
};
export type ImportResult = { kind: "row"; row: ImportRow } | { kind: "skipped" } | { kind: "rejected"; reason: string };

const rejected = (reason: string): ImportResult => ({ kind: "rejected", reason });

export function importRow(raw: unknown, dataDate: string): ImportResult {
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) return rejected("bad_row");
  const p = raw as Record<string, unknown>;
  if (p.countries_tags != null && !Array.isArray(p.countries_tags)) return rejected("bad_row");
  if (marketOf(p.countries_tags as string[] | undefined) !== "INDIA") return { kind: "skipped" };
  if (typeof p.code !== "string" || !validBarcode(p.code)) return rejected("bad_row");
  if (p.product_type !== undefined && p.product_type !== "food") return rejected("not_food");
  const v = p.schema_version;
  if (!(SUPPORTED_SCHEMA_VERSIONS as readonly unknown[]).includes(v)) return rejected(`format_${typeof v === "number" ? v : "none"}`);

  const out = readOffBody({ status: "success", product: p }, p.code, dataDate);
  if (out.kind === "code_mismatch") return rejected("invalid_barcode"); // same code on both sides: not a valid GTIN
  if (out.kind === "unrecognised_schema") return rejected("unreadable");
  const d = out.data;
  // An empty copy would hide what someone adds to OFF later, until it expires; the live lookup keeps those.
  if (!d || (!d.nutrients.some((n) => n.declaredValue !== null) && !d.ingredients && !d.allergenTags.length && !d.tracesTags.length)) return rejected("empty");
  // Postgres jsonb refuses NUL and lone surrogates, and one such row would fail its whole batch.
  if (/\\u(0000|d[89a-f])/i.test(JSON.stringify(out))) return rejected("unstorable_text");
  return {
    kind: "row",
    row: { source: "open_food_facts", key: p.code, payload: { ...out, licence: "ODbL-1.0" }, api_version: OFF_API_VERSION, retrieved_at: dataDate, source_last_modified: d.product.sourceLastModified ?? null },
  };
}

/** A daily change file's name (from the remote index, untrusted) → name + time of its last change. null = not one. */
export function deltaFile(name: string): { name: string; date: string } | null {
  const m = /^openfoodfacts_products_\d{10}_(\d{10})\.json\.gz$/.exec(name);
  return m && m[0] === name ? { name, date: new Date(Number(m[1]) * 1000).toISOString() } : null;
}
