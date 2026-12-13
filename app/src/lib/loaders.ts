// Shared server loaders. All queries run AS the caller, so RLS scopes them to the caller's household.
import "server-only";
import type { Caller } from "./server";
import { NUT_COLS, rowToPack, rowToProduct, rowToRecord, scanCols, type PackRow, type ScanNutrientRow, type ScanRow } from "./scanRows";
import { CATALOGUE_SELECT, rowToCatalogue, type CatalogueRow } from "./catalogueRows";
import type { PackText, ProductInfo } from "@/contracts";
import type { NutrientRecord } from "@/types/nutrition";
import type { CatalogueProduct } from "@/types/catalogue";

export async function loadScan(c: Caller, scanId: string): Promise<{ scan: ScanRow; product: ProductInfo; nutrients: NutrientRecord[]; pack?: PackText } | null> {
  if (!/^[0-9a-f-]{36}$/i.test(scanId)) return null;
  const scan = await c.db.from("scans").select(scanCols()).eq("id", scanId).maybeSingle();
  if (scan.error || !scan.data) return null;
  const nuts = await c.db.from("scan_nutrients").select(NUT_COLS).eq("scan_id", scanId);
  if (nuts.error) return null;
  const s = scan.data as unknown as ScanRow;
  const pack = rowToPack(scan.data as unknown as Partial<PackRow>);
  return { scan: s, product: rowToProduct(s), nutrients: (nuts.data as unknown as ScanNutrientRow[]).map((n) => rowToRecord(n, s)), ...(pack ? { pack } : {}) };
}

export async function loadCatalogue(c: Pick<Caller, "db">): Promise<CatalogueProduct[] | null> {
  const r = await c.db.from("catalogue_products").select(CATALOGUE_SELECT);
  if (r.error) return null;
  return (r.data as unknown as CatalogueRow[]).map(rowToCatalogue);
}

export interface ProfileView {
  id: string;
  displayName: string;
  isOwner: boolean;
  isIllustrative: boolean;
  consent: { family_lens: "granted" | "withdrawn" | "pending" };
  targets: { nutrientId: string; value: string; unit: string; timeBasis: "per_day"; origin: string }[];
}

export async function loadProfiles(c: Caller): Promise<ProfileView[] | null> {
  const r = await c.db
    .from("profiles")
    .select("id,display_name,is_owner,is_illustrative,created_at,consents(scope,status),user_targets(nutrient_id,value,unit,time_basis,origin)")
    .eq("household_id", c.householdId)
    .order("created_at");
  if (r.error) return null;
  type Row = {
    id: string;
    display_name: string;
    is_owner: boolean;
    is_illustrative: boolean;
    consents: { scope: string; status: "granted" | "withdrawn" }[];
    user_targets: { nutrient_id: string; value: number | string; unit: string; time_basis: "per_day"; origin: string }[];
  };
  return (r.data as unknown as Row[]).map((p) => ({
    id: p.id,
    displayName: p.display_name,
    isOwner: p.is_owner,
    isIllustrative: p.is_illustrative,
    consent: { family_lens: p.consents.find((x) => x.scope === "family_lens")?.status ?? "pending" },
    targets: p.user_targets.map((t) => ({ nutrientId: t.nutrient_id, value: String(t.value), unit: t.unit, timeBasis: t.time_basis, origin: t.origin })),
  }));
}
