// POST /api/catalogue/contribute — share a product's label values with other RAHASYA users (opt-in, unticked by default).
// Signed in (route(): household from the token), 6/min and 20/day per user. The shared identity (GTIN, pack, variant
// key, market, preparation) is built and checked on the server; a missing part is refused with 400 and nothing is
// written. The row is inserted AS the caller (RLS: only as themselves, not blocked, "unconfirmed"); consensus then runs
// with the service role. Only product facts are stored: nothing about the person or their family.
import { fail, hit, json, readJson, route, serviceClient } from "@/lib/server";
import { validateContribution } from "@/catalogue/contribution";
import { runConsensus } from "@/catalogue/server";

export const POST = route("catalogue_contribute", 6, async (req, c) => {
  if (!(await hit(c, "catalogue_contribute_day", 86_400, 20))) return fail(429, "rate_limited", "Today's sharing limit is reached.");
  const v = validateContribution(await readJson(req, 16 * 1024));
  if (!v.ok) return fail(400, `bad_${v.reason}`, v.reason === "barcode" ? "A valid product barcode is needed." : v.reason === "pack" ? "The pack size is needed (for example 100 g)." : "Check the values.");
  const me = await c.db.rpc("my_contributor");
  if (me.error || typeof me.data !== "string") return fail(me.error?.code === "PGRST202" || me.error?.code === "42883" ? 503 : 500, "unavailable", "Sharing is not available right now.");
  const own = await c.db.from("contributors").select("blocked_at").eq("id", me.data).maybeSingle();
  if (own.error) return fail(500, "db_error", "Sharing is not available right now.");
  if (own.data?.blocked_at) return fail(403, "blocked", "Sharing is turned off for this account.");
  const r = v.row;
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
  if (ins.error || !ins.data) return fail(500, "db_error", "Could not share these values.");
  // Consensus is best-effort here: the contribution is stored either way, and the next one re-runs it.
  const svc = serviceClient();
  const cons = svc ? await runConsensus(svc, r.key) : null;
  return json({ id: ins.data.id, published: Boolean(cons?.ok && cons.versionId) }, 201);
});
