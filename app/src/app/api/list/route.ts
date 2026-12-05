// /api/list — household shopping list (doc 05 §5, TC-LIST-01/02, TC-SEC-04).
import { ListAddZ, ListDeleteZ } from "@/contracts";
import { fail, json, readJson, route } from "@/lib/server";

export const GET = route("list", 60, async (_req, c) => {
  const r = await c.db
    .from("list_items")
    .select("id,note,created_at,catalogue_products(id,name,brand,variant)")
    .eq("household_id", c.householdId)
    .order("created_at", { ascending: false });
  if (r.error) return fail(500, "db_error", "Could not load your list.");
  return json({ items: r.data });
});

export const POST = route("list", 60, async (req, c) => {
  const body = ListAddZ.safeParse(await readJson(req)); // any household_id in the body is ignored
  if (!body.success) return fail(400, "bad_request", "Bad request.");
  const exists = await c.db.from("catalogue_products").select("id").eq("id", body.data.catalogueProductId).maybeSingle();
  if (!exists.data) return fail(404, "not_found", "Product not found.");
  const r = await c.db
    .from("list_items")
    .upsert(
      { household_id: c.householdId, catalogue_product_id: body.data.catalogueProductId, note: body.data.note ?? null },
      { onConflict: "household_id,catalogue_product_id" },
    )
    .select("id")
    .single();
  if (r.error) return fail(500, "db_error", "Could not save.");
  return json({ id: r.data.id }, 201);
});

export const DELETE = route("list", 60, async (req, c) => {
  const body = ListDeleteZ.safeParse(await readJson(req));
  if (!body.success) return fail(400, "bad_request", "Bad request.");
  const r = await c.db.from("list_items").delete().eq("id", body.data.id).eq("household_id", c.householdId).select("id");
  if (r.error || !r.data?.length) return fail(404, "not_found", "Not found.");
  return json({ ok: true });
});
