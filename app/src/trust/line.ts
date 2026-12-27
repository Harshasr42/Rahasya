// T6 trust line: the one line at the top of /product. Pure; built from what the screen already holds.
// - identity: the barcode on the user's own pack matched this record / the user confirmed it / not confirmed
//   (trustRequest decides which barcode is the user's; a record picked from search is never "barcode match")
// - basis: where the values shown come from (sourceTypeOf, the Trust Engine's own mapping)
// - checks: one per declared field (validateFields + the row's review state), one per label-text finding (checkSanity),
//   and the FSSAI licence number's format. A check that could not run is not counted either way.
import type { CurrentProduct } from "@/components/AppState";
import type { IdentityHandoff } from "@/contracts/candidate";
import { validateFields } from "@/nutrition/fieldValidation";
import type { SanityResult } from "@/nutrition/sanity";
import type { NutrientId, NutrientRecord } from "@/types/nutrition";
import { sourceTypeOf } from "./engine";
import { trustRequest } from "./fromScan";

export type LineIdentity = "exact_barcode" | "user_confirmed" | "unconfirmed";
export type LineBasis = "your_packet" | "catalogue" | "community_agreed" | "community" | "off" | "web" | "other_pack" | "estimate" | "none";
export type ToCheck =
  | { kind: "field"; nutrientId: NutrientId }
  | { kind: "label"; code: string }
  | { kind: "licence" };

export interface TrustLine {
  identity: LineIdentity;
  basis: LineBasis;
  passed: number;
  toCheck: ToCheck[];
  licence: LicenceFormat;
}

/**
 * FSSAI licence / registration numbers are 14 digits (FSSAI, FAQs on Licensing & Registration, FoSCoS, 21.12.2022,
 * Q43). Format only: this never says the number is real, valid or belongs to this product.
 */
export type LicenceFormat = "not_read" | "format_ok" | "format_wrong";
export function licenceFormat(text: string | null | undefined): LicenceFormat {
  if (!text?.trim()) return "not_read";
  // Spaces inside a printed number are joined; separate numbers (brand owner, manufacturer) stay separate.
  const numbers = text.replace(/(\d)\s+(?=\d)/g, "$1").match(/\d+/g) ?? [];
  return numbers.length > 0 && numbers.every((n) => n.length === 14) ? "format_ok" : "format_wrong";
}

const UNDER_REVIEW: readonly NutrientRecord["extractionState"][] = ["needs_review", "awaiting_confirmation", "not_readable"];

function basisOf(nutrients: NutrientRecord[]): LineBasis {
  const values = nutrients.filter((n) => n.declaredValue !== null);
  if (!values.length) return "none";
  if (values.some((n) => sourceTypeOf(n) === "packet" || sourceTypeOf(n) === "correction")) return "your_packet";
  if (values.some((n) => n.source === "catalogue_double_transcription" || n.source === "manufacturer")) return "catalogue";
  if (values.some((n) => n.source === "community")) return values.every((n) => n.source !== "community" || n.evidenceStatus === "community_agreed") ? "community_agreed" : "community";
  if (values.some((n) => n.source === "open_food_facts")) return "off";
  // Only values that are not this packet's own record are left: name the least certain kind.
  return values.some((n) => n.source === "estimate") ? "estimate" : values.some((n) => n.source === "other_pack") ? "other_pack" : "web";
}

export function trustLine(scan: CurrentProduct, identity: IdentityHandoff | null, sanity: Pick<SanityResult, "findings"> | null): TrustLine {
  const req = trustRequest(scan, identity);
  const fromDatabase = scan.product.dataSource === "open_food_facts" || scan.product.dataSource === "catalogue";
  const id: LineIdentity = req.barcode && fromDatabase ? "exact_barcode" : req.confirmed || req.current.labelConfirmed ? "user_confirmed" : "unconfirmed";

  // Our own estimate always passes our own checks: counting them would say nothing.
  if (scan.product.dataSource === "estimate") return { identity: id, basis: "estimate", passed: 0, toCheck: [], licence: "not_read" };

  const toCheck: ToCheck[] = [];
  let passed = 0;
  // A label value that passed every check when it was read counts as checked, though the user has not confirmed it.
  const open = new Set(scan.nutrients.filter((n) => UNDER_REVIEW.includes(n.extractionState) && n.evidenceStatus !== "live_decoded").map((n) => n.nutrientId));
  for (const f of validateFields(scan.nutrients, scan.ingredients)) {
    if (f.status === "NOT_DECLARED" || f.status === "MISSING") continue;
    const review = open.has(f.nutrientId);
    if ((f.status === "VALID" || f.status === "ZERO_DECLARED") && !review) passed++;
    else toCheck.push({ kind: "field", nutrientId: f.nutrientId });
  }
  // Findings about the table are already counted on their fields; statement and veg-mark findings have none.
  for (const f of sanity?.findings ?? []) if (!f.nutrients.length) toCheck.push({ kind: "label", code: f.code });

  const licence = licenceFormat(scan.product.fssaiLicence);
  if (licence === "format_ok") passed++;
  else if (licence === "format_wrong") toCheck.push({ kind: "licence" });

  return { identity: id, basis: basisOf(scan.nutrients), passed, toCheck, licence };
}
