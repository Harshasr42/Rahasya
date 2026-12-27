// Smart Label Verification: the community database record (Open Food Facts) vs the values read from the user's
// own packet photo, field by field. Pure, deterministic, unit-tested. Nothing here overwrites either source; the
// result only says how well they agree and what the user should look at.
//
// Status per field
//   VERIFIED                    both sources state it and agree within the field's tolerance
//   NEEDS_REVIEW                they differ by a little (rounding, serving basis, unclear photo) or can't be put on
//                               the same basis
//   USER_VERIFICATION_REQUIRED  a significant conflict: the user must confirm what the packet says
//   NOT_AVAILABLE               missing from one or both sources (missing is never treated as 0)
//   NOT_APPLICABLE              the source marks it as not applicable to this product
//
// Nutrient tolerances (compared per 100 g / 100 ml after unit conversion; relative = |a−b| / max(a,b)).
// "Agree" if within EITHER the absolute or the relative bound. Bounds follow label-rounding practice: small
// absolute slack for small amounts, about 5 % for agreement and 20 % for a likely rounding / reformulation gap.
//   energy         agree ≤ 5 kcal or 5 %      review ≤ 20 kcal or 20 %
//   protein, carbohydrate, total/added sugars, total fat, fibre
//                  agree ≤ 0.5 g or 5 %       review ≤ 2 g or 20 %
//   saturated fat  agree ≤ 0.3 g or 5 %       review ≤ 1 g or 20 %
//   trans fat      agree ≤ 0.1 g              review ≤ 0.3 g
//   sodium, cholesterol (mg)
//                  agree ≤ 10 mg or 5 %       review ≤ 50 mg or 20 %
//   salt           agree ≤ 0.03 g or 5 %      review ≤ 0.1 g or 20 %
// A value the photo reader marked unclear (needs_review / not_readable) is never VERIFIED.
import Decimal from "decimal.js";
import { calculate } from "./engine";
import type { NutrientId, NutrientRecord, QtyUnit } from "@/types/nutrition";
import type { ProductInfo } from "@/contracts";

export type VerifyStatus = "VERIFIED" | "NEEDS_REVIEW" | "USER_VERIFICATION_REQUIRED" | "NOT_AVAILABLE" | "NOT_APPLICABLE";
export type FieldKind = "identity" | "nutrient" | "text";

export interface FieldResult {
  field: string;
  kind: FieldKind;
  status: VerifyStatus;
  /** Display strings, as each source states them (nutrients: per 100 g/ml after conversion). */
  db: string | null;
  label: string | null;
  reasons: string[];
  nutrientId?: NutrientId;
}

export interface VerifySide {
  product: Pick<ProductInfo, "name" | "brand" | "variant" | "netQty" | "netUnit">;
  nutrients: NutrientRecord[];
  ingredients?: string | null;
  allergenTags?: string[];
}

interface Tol {
  agreeAbs: number;
  agreeRel: number;
  reviewAbs: number;
  reviewRel: number;
}
const MACRO: Tol = { agreeAbs: 0.5, agreeRel: 0.05, reviewAbs: 2, reviewRel: 0.2 };
const TOL: Record<NutrientId, Tol> = {
  energy: { agreeAbs: 5, agreeRel: 0.05, reviewAbs: 20, reviewRel: 0.2 },
  protein: MACRO,
  carbohydrate: MACRO,
  total_sugars: MACRO,
  added_sugars: MACRO,
  total_fat: MACRO,
  fibre: MACRO,
  saturated_fat: { agreeAbs: 0.3, agreeRel: 0.05, reviewAbs: 1, reviewRel: 0.2 },
  trans_fat: { agreeAbs: 0.1, agreeRel: 0, reviewAbs: 0.3, reviewRel: 0 },
  sodium: { agreeAbs: 10, agreeRel: 0.05, reviewAbs: 50, reviewRel: 0.2 },
  cholesterol: { agreeAbs: 10, agreeRel: 0.05, reviewAbs: 50, reviewRel: 0.2 },
  salt: { agreeAbs: 0.03, agreeRel: 0.05, reviewAbs: 0.1, reviewRel: 0.2 },
};
export const TOLERANCES = TOL;

/** Unit each nutrient is compared in. */
const CMP_UNIT = (id: NutrientId): "kcal" | "mg" | "g" => (id === "energy" ? "kcal" : id === "sodium" || id === "cholesterol" ? "mg" : "g");

const toCmp = (v: Decimal, unit: string | null, target: "kcal" | "mg" | "g"): Decimal | null => {
  if (target === "kcal") return unit === "kcal" ? v : unit === "kJ" ? v.div(4.184) : null;
  const g = unit === "g" ? v : unit === "mg" ? v.div(1000) : unit === "mcg" ? v.div(1_000_000) : null;
  if (!g) return null;
  return target === "mg" ? g.mul(1000) : g;
};

/** The record's value per 100 g or 100 ml in the comparison unit, or why it can't be put on that basis. */
export function per100(r: NutrientRecord): { value: Decimal; qty: QtyUnit } | { blocked: string } {
  const qty: QtyUnit | null =
    r.basis === "per_100g" ? "g" : r.basis === "per_100ml" ? "ml" : r.basis === "per_serving" ? r.servingUnit : r.basis === "per_pack" ? r.netUnit : null;
  if (!qty) return { blocked: r.basis === "per_serving" ? "serving_size_unknown" : r.basis === "per_pack" ? "pack_size_unknown" : "basis_unclear" };
  // Arithmetic only: the confirmation state is judged separately (OCR confidence below).
  const c = calculate({ ...r, extractionState: "user_confirmed" }, { kind: "quantity", value: "100", unit: qty });
  if (c.blocked) return { blocked: c.reason };
  const v = toCmp(c.value, c.unit, CMP_UNIT(r.nutrientId));
  return v ? { value: v, qty } : { blocked: "unit_mismatch" };
}

const fmt = (v: Decimal, id: NutrientId, qty: QtyUnit) => `${v.toDecimalPlaces(v.abs().lt(10) ? 2 : 1).toString()} ${CMP_UNIT(id)} / 100 ${qty}`;
const usable = (r: NutrientRecord | undefined) => !!r && r.declaredValue !== null;
const unclear = (r: NutrientRecord) => r.extractionState === "needs_review" || r.extractionState === "not_readable";

/** One nutrient: database record vs packet-photo record. */
export function compareNutrient(id: NutrientId, db: NutrientRecord | undefined, label: NutrientRecord | undefined): FieldResult {
  const base = { field: id, kind: "nutrient" as const, nutrientId: id };
  if (db?.unavailableReason === "not_applicable" || label?.unavailableReason === "not_applicable")
    return { ...base, status: "NOT_APPLICABLE", db: null, label: null, reasons: ["not_applicable"] };
  const a = usable(db) ? per100(db!) : null;
  const b = usable(label) ? per100(label!) : null;
  const show = (x: typeof a) => (x && "value" in x ? fmt(x.value, id, x.qty) : null);
  if (!a || !b) return { ...base, status: "NOT_AVAILABLE", db: show(a), label: show(b), reasons: [!a && !b ? "missing_both" : !a ? "missing_in_database" : "missing_on_packet"] };
  if ("blocked" in a || "blocked" in b) return { ...base, status: "NEEDS_REVIEW", db: show(a), label: show(b), reasons: ["different_basis", ...("blocked" in a ? [a.blocked] : []), ...("blocked" in b ? [b.blocked] : [])] };
  if (a.qty !== b.qty) return { ...base, status: "NEEDS_REVIEW", db: show(a), label: show(b), reasons: ["per_g_vs_per_ml"] };
  const tol = TOL[id];
  const diff = a.value.minus(b.value).abs();
  const big = Decimal.max(a.value, b.value);
  const rel = big.isZero() ? new Decimal(0) : diff.div(big);
  const within = (abs: number, r: number) => diff.lte(abs) || (r > 0 && rel.lte(r));
  let status: VerifyStatus = within(tol.agreeAbs, tol.agreeRel) ? "VERIFIED" : within(tol.reviewAbs, tol.reviewRel) ? "NEEDS_REVIEW" : "USER_VERIFICATION_REQUIRED";
  const reasons = status === "VERIFIED" ? [] : [status === "NEEDS_REVIEW" ? "small_difference" : "large_difference"];
  if (unclear(label!)) {
    reasons.push("photo_unclear");
    if (status === "VERIFIED") status = "NEEDS_REVIEW";
    else if (status === "NEEDS_REVIEW") status = "USER_VERIFICATION_REQUIRED";
  }
  return { ...base, status, db: show(a), label: show(b), reasons };
}

const norm = (s: string | null | undefined) => (s ?? "").toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, " ").trim();

function compareText(field: string, db: string | null | undefined, label: string | null | undefined, conflict: VerifyStatus): FieldResult {
  const a = norm(db);
  const b = norm(label);
  const base = { field, kind: "identity" as const, db: db?.trim() || null, label: label?.trim() || null };
  if (!a || !b) return { ...base, status: "NOT_AVAILABLE", reasons: [!a && !b ? "missing_both" : !a ? "missing_in_database" : "missing_on_packet"] };
  if (a === b) return { ...base, status: "VERIFIED", reasons: [] };
  if (a.includes(b) || b.includes(a)) return { ...base, status: "NEEDS_REVIEW", reasons: ["partly_matches"] };
  return { ...base, status: conflict, reasons: ["differs"] };
}

const words = (s: string) => new Set(norm(s).split(" ").filter((w) => w.length > 2));

export function verifyLabel(db: VerifySide, label: VerifySide): FieldResult[] {
  const out: FieldResult[] = [
    compareText("name", db.product.name, label.product.name, "USER_VERIFICATION_REQUIRED"),
    compareText("brand", db.product.brand, label.product.brand, "USER_VERIFICATION_REQUIRED"),
    // A different flavour/variant is a different product, never "close enough".
    compareText("variant", db.product.variant, label.product.variant, "USER_VERIFICATION_REQUIRED"),
    // A different pack size changes nothing per 100 g, so it is only worth a look.
    compareText(
      "netQty",
      db.product.netQty ? `${Number(db.product.netQty)} ${db.product.netUnit ?? ""}`.trim() : null,
      label.product.netQty ? `${Number(label.product.netQty)} ${label.product.netUnit ?? ""}`.trim() : null,
      "NEEDS_REVIEW",
    ),
  ];
  const ids = [...new Set([...db.nutrients, ...label.nutrients].map((n) => n.nutrientId))];
  const pick = (rs: NutrientRecord[], id: NutrientId) => rs.find((n) => n.nutrientId === id && n.declaredValue !== null) ?? rs.find((n) => n.nutrientId === id);
  for (const id of ids) out.push(compareNutrient(id, pick(db.nutrients, id), pick(label.nutrients, id)));

  // Ingredients: word overlap. New allergens on the packet are never ignored.
  const ia = db.ingredients ?? null;
  const ib = label.ingredients ?? null;
  if (!ia || !ib) out.push({ field: "ingredients", kind: "text", status: "NOT_AVAILABLE", db: ia, label: ib, reasons: [!ib ? "missing_on_packet" : "missing_in_database"] });
  else {
    const A = words(ia);
    const B = words(ib);
    const inter = [...A].filter((w) => B.has(w)).length;
    const j = inter / Math.max(1, new Set([...A, ...B]).size);
    out.push({ field: "ingredients", kind: "text", status: j >= 0.9 ? "VERIFIED" : j >= 0.6 ? "NEEDS_REVIEW" : "USER_VERIFICATION_REQUIRED", db: ia, label: ib, reasons: j >= 0.9 ? [] : ["ingredients_differ"] });
  }
  const aa = db.allergenTags ?? null;
  const ab = label.allergenTags ?? null;
  if (!aa?.length && !ab?.length) out.push({ field: "allergens", kind: "text", status: "NOT_AVAILABLE", db: null, label: null, reasons: ["missing_both"] });
  else if (!ab) out.push({ field: "allergens", kind: "text", status: "NOT_AVAILABLE", db: aa!.join(", "), label: null, reasons: ["missing_on_packet"] });
  else {
    const added = ab.filter((x) => !(aa ?? []).includes(x));
    const removed = (aa ?? []).filter((x) => !ab.includes(x));
    out.push({
      field: "allergens",
      kind: "text",
      status: added.length ? "USER_VERIFICATION_REQUIRED" : removed.length ? "NEEDS_REVIEW" : "VERIFIED",
      db: (aa ?? []).join(", ") || null,
      label: ab.join(", ") || null,
      reasons: [...(added.length ? [`new_on_packet:${added.join(",")}`] : []), ...(removed.length ? [`not_on_packet:${removed.join(",")}`] : [])],
    });
  }
  return out;
}

export const ATTENTION: VerifyStatus[] = ["USER_VERIFICATION_REQUIRED", "NEEDS_REVIEW"];
export const needsAttention = (r: FieldResult) => ATTENTION.includes(r.status);
export function summarise(rs: FieldResult[]) {
  const n = (s: VerifyStatus) => rs.filter((r) => r.status === s).length;
  return { verified: n("VERIFIED"), review: n("NEEDS_REVIEW"), required: n("USER_VERIFICATION_REQUIRED"), notAvailable: n("NOT_AVAILABLE") + n("NOT_APPLICABLE") };
}

export type Decision = "packet" | "database";
/**
 * The nutrients used for this product's assessment after verification. Both sources stay intact; each value keeps
 * its own source and evidence status:
 *  - "packet" decision → the packet record (the caller confirms it first, so it is user_confirmed_against_package)
 *  - "database" decision, VERIFIED or small (NEEDS_REVIEW) gaps → the database record, still labelled community data
 *  - unresolved large conflict → held back (needs_review), so no calculation or recommendation uses it
 *  - only on the packet → the packet record (usable once the user confirms it)
 */
export function assessmentNutrients(results: FieldResult[], db: NutrientRecord[], label: NutrientRecord[], decisions: Partial<Record<string, Decision>>): NutrientRecord[] {
  const out: NutrientRecord[] = [];
  for (const r of results) {
    if (r.kind !== "nutrient" || !r.nutrientId) continue;
    const id = r.nutrientId;
    const d = db.find((n) => n.nutrientId === id && n.declaredValue !== null) ?? db.find((n) => n.nutrientId === id);
    const l = label.find((n) => n.nutrientId === id && n.declaredValue !== null) ?? label.find((n) => n.nutrientId === id);
    const choice = decisions[id];
    if (choice === "packet" && l) out.push(l);
    else if (choice === "database" && d) out.push(d);
    else if (r.status === "USER_VERIFICATION_REQUIRED") {
      if (d) out.push({ ...d, extractionState: "needs_review" });
      else if (l) out.push({ ...l, extractionState: "needs_review" });
    } else if (d && d.declaredValue !== null) out.push(d);
    else if (l) out.push(l);
    else if (d) out.push(d);
  }
  return out;
}
