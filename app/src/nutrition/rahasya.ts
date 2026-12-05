// Rahasya Connect summary builder — doc 04 §8 (T-36). Pure, client-side, never stored.
// Built ONLY from user-confirmed fields and what the user typed; missing → "not available". No profile/health data.
import type { ProductInfo } from "@/contracts";

export const RAHASYA_CATEGORIES = ["misleading_claim", "ingredients", "allergen", "adulteration", "expired", "other"] as const;
export type RahasyaCategory = (typeof RAHASYA_CATEGORIES)[number];

/** The strongest state that exists. There is deliberately no "submitted" or "resolved" (TC-RC-09). */
export const RAHASYA_STEPS = ["gate", "category", "explain", "checklist", "summary", "before_link", "portal_opened"] as const;
export type RahasyaStep = (typeof RAHASYA_STEPS)[number];

export interface UserProvided {
  description?: string;
  purchasePlace?: string;
  purchaseDate?: string;
  batch?: string;
  mfgDate?: string;
  expiryDate?: string;
}

export interface SummaryInput {
  category: RahasyaCategory;
  categoryLabel: string;
  product: Pick<ProductInfo, "name" | "brand" | "variant" | "fssaiLicence">;
  /** Whether the product fields were confirmed by the user (scan confirmed) — unconfirmed fields are not used. */
  productConfirmed: boolean;
  user: UserProvided;
  labels: Record<"product" | "variant" | "brand" | "licence" | "batch" | "mfgDate" | "expiryDate" | "purchasePlace" | "purchaseDate" | "describe", string>;
  notAvailable: string;
}

const clean = (s: string | null | undefined) => {
  const v = (s ?? "").replace(/[\u0000-\u001f]/g, " ").trim().slice(0, 600);
  return v === "" ? null : v;
};

export function buildSummary(i: SummaryInput): string {
  const na = i.notAvailable;
  const p = i.productConfirmed ? i.product : { name: null, brand: null, variant: null, fssaiLicence: null };
  const line = (label: string, v: string | null | undefined) => `${label}: ${clean(v) ?? na}`;
  return [
    i.categoryLabel,
    "",
    line(i.labels.product, p.name),
    line(i.labels.variant, p.variant),
    line(i.labels.brand, p.brand),
    line(i.labels.licence, p.fssaiLicence),
    line(i.labels.batch, i.user.batch),
    line(i.labels.mfgDate, i.user.mfgDate),
    line(i.labels.expiryDate, i.user.expiryDate),
    line(i.labels.purchasePlace, i.user.purchasePlace),
    line(i.labels.purchaseDate, i.user.purchaseDate),
    line(i.labels.describe, i.user.description),
  ].join("\n");
}
