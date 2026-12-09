// /api/admin/catalogue — admin review of the shared catalogue (cookie from /api/admin/session; Origin and IP checked).
// GET: versions whose supporting entries were withdrawn (derived, never stored on the version), and identity keys still
// waiting (conflicts, close-but-not-identical values) with their submitted values. No contributor ids are returned.
// POST: record a review outcome; pick ONE OF THE SUBMITTED values for a close case (publishes an "admin" version through
// the same consensus code); reject an entry; block the account behind an entry.
import { z } from "zod";
import { fail, json, readJson, serviceClient } from "@/lib/server";
import { requireAdmin } from "@/lib/adminAuth";
import { evaluateConsensus, type ContribNutrient, type IdentityKey, type PoolEntry } from "@/catalogue/consensus";
import { runConsensus } from "@/catalogue/server";
import { NUTRIENT_IDS } from "@/types/nutrition";

const KeyZ = z
  .object({
    barcode: z.string().regex(/^\d{14}$/),
    packQty: z.string().regex(/^\d{1,6}(\.\d{1,3})?$/),
    packUnit: z.enum(["g", "ml"]),
    variantKey: z.string().max(80),
    market: z.enum(["INDIA", "OTHER", "UNKNOWN"]),
    preparation: z.enum(["as_sold", "prepared"]),
  })
  .strict();
const Uuid = z.string().uuid();
const ActionZ = z.discriminatedUnion("action", [
  z.object({ action: z.literal("review"), versionId: Uuid, decision: z.enum(["kept", "withdrawn", "needs_more_evidence"]), note: z.string().max(500).optional() }).strict(),
  z.object({ action: z.literal("pick"), key: KeyZ, nutrientId: z.enum(NUTRIENT_IDS), value: z.string().regex(/^\d{1,6}(\.\d{1,3})?$/) }).strict(),
  z.object({ action: z.literal("reject"), contributionId: Uuid }).strict(),
  z.object({ action: z.literal("block"), contributionId: Uuid, reason: z.string().max(200).optional() }).strict(),
]);

type KeyRow = { barcode: string; pack_qty: number | string; pack_unit: "g" | "ml"; variant_key: string; market: IdentityKey["market"]; preparation: IdentityKey["preparation"] };
const toKey = (r: KeyRow): IdentityKey => ({ barcode: r.barcode, packQty: String(r.pack_qty), packUnit: r.pack_unit, variantKey: r.variant_key, market: r.market, preparation: r.preparation });
const keyId = (k: IdentityKey) => [k.barcode, k.packQty, k.packUnit, k.variantKey, k.market, k.preparation].join("|");

export async function GET(req: Request): Promise<Response> {
  const denied = await requireAdmin(req);
  if (denied) return fail(denied.status, denied.code, denied.message);
  const svc = serviceClient();
  if (!svc) return fail(503, "not_configured", "The database is not configured.");
  const reduced = await svc.from("catalogue_version_status").select("version_id,nutrient_id,field_basis,published_agreeing,remaining_evidence").eq("evidence_reduced", true).limit(200);
  const waiting = await svc.from("contributions").select("barcode,pack_qty,pack_unit,variant_key,market,preparation").in("status", ["unconfirmed", "conflict"]).order("created_at", { ascending: false }).limit(500);
  if (reduced.error || waiting.error) return fail(500, "db_error", "Could not load the review list.");
  const keys = new Map<string, IdentityKey>();
  for (const r of waiting.data as KeyRow[]) if (keys.size < 50) keys.set(keyId(toKey(r)), toKey(r));
  const now = Date.now();
  const items = [];
  for (const key of keys.values()) {
    const pool = await svc.rpc("consensus_pool", { p_barcode: key.barcode, p_pack_qty: key.packQty, p_pack_unit: key.packUnit, p_variant_key: key.variantKey, p_market: key.market, p_preparation: key.preparation });
    if (pool.error) return fail(500, "db_error", "Could not load the review list.");
    const rows = pool.data as { id: string; contributor_id: string; created_at: string; account_created_at: string; blocked: boolean; status: PoolEntry["status"]; name: string; brand: string | null; variant: string | null; category_tags: string[] | null; nutrients: ContribNutrient[] }[];
    const entries: PoolEntry[] = rows.map((r) => ({ id: r.id, contributorId: r.contributor_id, createdAt: r.created_at, accountCreatedAt: r.account_created_at, blocked: r.blocked, status: r.status, key, name: r.name, brand: r.brand, variant: r.variant, categoryTags: r.category_tags ?? [], nutrients: r.nutrients }));
    const result = evaluateConsensus(entries, key, now, null);
    items.push({
      key,
      name: rows[rows.length - 1]?.name ?? "",
      states: result.nutrientStates,
      eligible: result.eligible.length,
      // Entry ids (for reject / block); never the contributor id.
      entries: rows.map((r) => ({ id: r.id, status: r.status, createdAt: r.created_at, nutrients: r.nutrients })),
    });
  }
  return json({ reduced: reduced.data, waiting: items });
}

export async function POST(req: Request): Promise<Response> {
  const denied = await requireAdmin(req);
  if (denied) return fail(denied.status, denied.code, denied.message);
  const svc = serviceClient();
  if (!svc) return fail(503, "not_configured", "The database is not configured.");
  const a = ActionZ.safeParse(await readJson(req, 4096));
  if (!a.success) return fail(400, "bad_request", "Unknown action.");
  const x = a.data;
  if (x.action === "review") {
    const r = await svc.from("version_reviews").insert({ version_id: x.versionId, decision: x.decision, note: x.note ?? null });
    return r.error ? fail(500, "db_error", "Could not save the review.") : json({ ok: true });
  }
  if (x.action === "pick") {
    const r = await runConsensus(svc, x.key, { [x.nutrientId]: x.value });
    if (!r.ok) return fail(500, "db_error", "Could not publish.");
    return json({ ok: true, published: Boolean(r.versionId), state: r.result.nutrientStates[x.nutrientId] ?? null });
  }
  if (x.action === "reject") {
    const r = await svc.from("contributions").update({ status: "rejected" }).eq("id", x.contributionId);
    return r.error ? fail(500, "db_error", "Could not reject.") : json({ ok: true });
  }
  const c = await svc.from("contributions").select("contributor_id").eq("id", x.contributionId).maybeSingle();
  if (c.error || !c.data) return fail(404, "not_found", "No such entry.");
  const b = await svc.from("contributors").update({ blocked_at: new Date().toISOString(), blocked_reason: x.reason ?? null }).eq("id", c.data.contributor_id);
  return b.error ? fail(500, "db_error", "Could not block.") : json({ ok: true });
}
