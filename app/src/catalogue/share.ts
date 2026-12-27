// Stores one validated entry AS the caller (RLS: only as themselves, not blocked) and re-runs the agreement check. Used by
// /api/catalogue/contribute and, for label photos that pass every check, by /api/extract. Product facts only.
import "server-only";
import { serviceClient, type Caller } from "@/lib/server";
import type { ContributionRow } from "./contribution";
import { runConsensus } from "./server";

export type ShareResult = { ok: true; id: string; published: boolean } | { ok: false; reason: "unavailable" | "blocked" | "db" };

export async function shareContribution(c: Caller, r: ContributionRow): Promise<ShareResult> {
  const me = await c.db.rpc("my_contributor");
  if (me.error || typeof me.data !== "string") return { ok: false, reason: me.error?.code === "PGRST202" || me.error?.code === "42883" ? "unavailable" : "db" };
  const own = await c.db.from("contributors").select("blocked_at").eq("id", me.data).maybeSingle();
  if (own.error) return { ok: false, reason: "db" };
  if (own.data?.blocked_at) return { ok: false, reason: "blocked" };
  const ins = await c.db
    .from("contributions")
    .insert({
      contributor_id: me.data,
      barcode: r.key.barcode,
      pack_qty: r.key.packQty,
      pack_unit: r.key.packUnit,
      variant_key: r.key.variantKey,
      market: r.key.market,
      preparation: r.key.preparation,
      name: r.name,
      brand: r.brand,
      variant: r.variant,
      category_tags: r.categoryTags,
      nutrients: r.nutrients,
      method: r.method,
      // Columns of 0009: named only when there is text, so sharing keeps working before it is applied.
      ...(r.ingredientsText ? { ingredients_text: r.ingredientsText } : {}),
      ...(r.allergenStatement ? { allergen_statement: r.allergenStatement } : {}),
      ...(r.mayContainStatement ? { may_contain_statement: r.mayContainStatement } : {}),
    })
    .select("id")
    .single();
  if (ins.error || !ins.data) return { ok: false, reason: "db" };
  // The agreement check is best-effort: the entry is stored either way, and the next one re-runs it.
  const svc = serviceClient();
  const cons = svc ? await runConsensus(svc, r.key) : null;
  return { ok: true, id: ins.data.id as string, published: Boolean(cons?.ok && cons.versionId) };
}
