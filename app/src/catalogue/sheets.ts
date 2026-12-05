// Double-transcription pipeline — doc 04 §2 (T-41, T-42, T-28).
// Two independent sheets → diff → zero mismatches required → catalogue rows with status double_transcribed.
// No path aliases here: the seed script imports this file directly with Node.

export const SHEET_COLUMNS = [
  "product_key",
  "name",
  "brand",
  "variant",
  "net_qty",
  "net_unit",
  "barcode",
  "category",
  "serving_qty",
  "serving_unit",
  "pieces_per_serving",
  "ingredients",
  "allergens_declared",
  "fssai_licence",
  "transcriber",
  "transcribed_on",
  "nutrient_id",
  "printed_name",
  "value",
  "unit",
  "basis",
  "unavailable_reason",
] as const;
export type SheetRow = Record<(typeof SHEET_COLUMNS)[number], string>;

/** Columns that identify who/when — excluded from the diff. */
const META = new Set(["transcriber", "transcribed_on"]);

/** RFC 4180 CSV parser (quoted fields, embedded commas, quotes and newlines). */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (quoted) {
      if (ch === '"' && text[i + 1] === '"') {
        field += '"';
        i++;
      } else if (ch === '"') quoted = false;
      else field += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === ",") {
      row.push(field);
      field = "";
    } else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && text[i + 1] === "\n") i++;
      row.push(field);
      if (row.some((f) => f.trim() !== "")) rows.push(row);
      row = [];
      field = "";
    } else field += ch;
  }
  row.push(field);
  if (row.some((f) => f.trim() !== "")) rows.push(row);
  return rows;
}

export function parseSheet(text: string): SheetRow[] {
  const [header, ...body] = parseCsv(text.replace(/^﻿/, ""));
  if (!header) throw new Error("Empty sheet");
  const missing = SHEET_COLUMNS.filter((c) => !header.includes(c));
  if (missing.length) throw new Error(`Sheet is missing columns: ${missing.join(", ")}`);
  return body.map((cells) => Object.fromEntries(SHEET_COLUMNS.map((c) => [c, (cells[header.indexOf(c)] ?? "").trim()])) as SheetRow);
}

const rowKey = (r: SheetRow) => `${r.product_key}|${r.nutrient_id}|${r.basis}`;

export interface Mismatch {
  key: string;
  column: string;
  a: string;
  b: string;
}

/** Every difference between the two sheets, cell by cell (doc 04 §2 step 3). */
export function diffSheets(a: SheetRow[], b: SheetRow[]): Mismatch[] {
  const out: Mismatch[] = [];
  const mb = new Map(b.map((r) => [rowKey(r), r]));
  const ma = new Map(a.map((r) => [rowKey(r), r]));
  for (const [k, ra] of ma) {
    const rb = mb.get(k);
    if (!rb) {
      out.push({ key: k, column: "(row)", a: "present", b: "missing" });
      continue;
    }
    for (const c of SHEET_COLUMNS) if (!META.has(c) && ra[c] !== rb[c]) out.push({ key: k, column: c, a: ra[c], b: rb[c] });
  }
  for (const k of mb.keys()) if (!ma.has(k)) out.push({ key: k, column: "(row)", a: "missing", b: "present" });
  return out;
}

export interface SeedProduct {
  key: string;
  name: string;
  brand: string;
  variant: string;
  net_qty: string;
  net_unit: string;
  barcode: string | null;
  category: string;
  serving_qty: string | null;
  serving_unit: string | null;
  pieces_per_serving: string | null;
  ingredients: string;
  allergens_declared: string | null;
  fssai_licence: string | null;
  evidence_status: "double_transcribed";
  transcriber_a: string;
  transcriber_b: string;
  reconciliation_notes: string | null;
  last_verified_at: string;
  nutrients: {
    nutrient_id: string;
    printed_name: string;
    declared_value: string | null;
    declared_unit: string | null;
    basis: string | null;
    unavailable_reason: string | null;
  }[];
}

const nn = (s: string) => (s === "" ? null : s);

/** Build seed rows. Refuses unless the sheets match exactly and come from two different transcribers. */
export function buildCatalogue(a: SheetRow[], b: SheetRow[], reconciliationNotes: string | null = null): SeedProduct[] {
  const mismatches = diffSheets(a, b);
  if (mismatches.length) throw new Error(`Sheets disagree in ${mismatches.length} cell(s); re-read the packs and fix the sheets first.`);
  const byProduct = new Map<string, SheetRow[]>();
  for (const r of a) byProduct.set(r.product_key, [...(byProduct.get(r.product_key) ?? []), r]);
  const products: SeedProduct[] = [];
  for (const [key, rows] of byProduct) {
    const p = rows[0];
    const bRow = b.find((r) => r.product_key === key)!;
    if (!p.transcriber || !bRow.transcriber || p.transcriber === bRow.transcriber)
      throw new Error(`${key}: the two sheets must come from two different named transcribers.`);
    for (const r of rows) {
      if (r.value === "" && r.unavailable_reason === "") throw new Error(`${key}/${r.nutrient_id}: a missing value needs an unavailable_reason.`);
      if (r.value !== "" && !/^\d+(\.\d+)?$/.test(r.value)) throw new Error(`${key}/${r.nutrient_id}: value must be a plain decimal as printed.`);
    }
    if (!p.name || !p.brand || !p.variant || !p.net_qty || !p.net_unit || !p.category || !p.ingredients)
      throw new Error(`${key}: name, brand, variant, net quantity, category and ingredients are required (E1, E2, E5).`);
    const dates = [p.transcribed_on, bRow.transcribed_on].filter(Boolean).sort();
    products.push({
      key,
      name: p.name,
      brand: p.brand,
      variant: p.variant,
      net_qty: p.net_qty,
      net_unit: p.net_unit,
      barcode: nn(p.barcode),
      category: p.category,
      serving_qty: nn(p.serving_qty),
      serving_unit: nn(p.serving_unit),
      pieces_per_serving: nn(p.pieces_per_serving),
      ingredients: p.ingredients,
      allergens_declared: nn(p.allergens_declared),
      fssai_licence: nn(p.fssai_licence),
      evidence_status: "double_transcribed",
      transcriber_a: p.transcriber,
      transcriber_b: bRow.transcriber,
      reconciliation_notes: reconciliationNotes,
      last_verified_at: dates[dates.length - 1] ?? new Date().toISOString().slice(0, 10),
      nutrients: rows.map((r) => ({
        nutrient_id: r.nutrient_id,
        printed_name: r.printed_name,
        declared_value: nn(r.value),
        declared_unit: nn(r.unit),
        basis: nn(r.basis),
        unavailable_reason: nn(r.unavailable_reason),
      })),
    });
  }
  return products;
}
