// Server side of the shared catalogue: load one identity key's pool (service role), run the pure consensus, and write
// the result atomically (publish_consensus). Never called with household data.
import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { NutrientId } from "@/types/nutrition";
import { evaluateConsensus, type ConsensusResult, type ContribNutrient, type IdentityKey, type PoolEntry, type VersionNutrient } from "./consensus";

const keyArgs = (k: IdentityKey) => ({ p_barcode: k.barcode, p_pack_qty: k.packQty, p_pack_unit: k.packUnit, p_variant_key: k.variantKey, p_market: k.market, p_preparation: k.preparation });

type PoolRow = { id: string; contributor_id: string; created_at: string; account_created_at: string; blocked: boolean; status: PoolEntry["status"]; name: string; brand: string | null; variant: string | null; category_tags: string[] | null; nutrients: ContribNutrient[] };

export async function runConsensus(svc: SupabaseClient, key: IdentityKey, adminPicks: Partial<Record<NutrientId, string>> = {}, now = Date.now()): Promise<{ ok: true; result: ConsensusResult; versionId: string | null } | { ok: false }> {
  const pool = await svc.rpc("consensus_pool", keyArgs(key));
  if (pool.error) return { ok: false };
  const latest = await svc
    .from("catalogue_versions")
    .select("nutrients")
    .eq("barcode", key.barcode)
    .eq("pack_qty", key.packQty)
    .eq("pack_unit", key.packUnit)
    .eq("variant_key", key.variantKey)
    .eq("market", key.market)
    .eq("preparation", key.preparation)
    .order("version", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (latest.error) return { ok: false };
  const entries: PoolEntry[] = ((pool.data ?? []) as PoolRow[]).map((r) => ({
    id: r.id,
    contributorId: r.contributor_id,
    createdAt: r.created_at,
    accountCreatedAt: r.account_created_at,
    blocked: r.blocked,
    status: r.status,
    key,
    name: r.name,
    brand: r.brand,
    variant: r.variant,
    categoryTags: r.category_tags ?? [],
    nutrients: r.nutrients,
  }));
  const result = evaluateConsensus(entries, key, now, latest.data ? { nutrients: latest.data.nutrients as VersionNutrient[] } : null, adminPicks);
  if (!result.statusUpdates.length && !result.version) return { ok: true, result, versionId: null };
  const v = result.version;
  const pub = await svc.rpc("publish_consensus", {
    p: {
      key: { barcode: key.barcode, pack_qty: key.packQty, pack_unit: key.packUnit, variant_key: key.variantKey, market: key.market, preparation: key.preparation },
      status_updates: result.statusUpdates,
      version: v && {
        basis: v.basis,
        name: v.name,
        brand: v.brand,
        variant: v.variant,
        category_tags: v.categoryTags,
        nutrients: v.nutrients,
        value_sources: v.valueSources,
        evidence: v.evidence.map((e) => ({ nutrient_id: e.nutrientId, contribution_id: e.contributionId })),
      },
    },
  });
  if (pub.error) return { ok: false };
  return { ok: true, result, versionId: (pub.data as string | null) ?? null };
}
