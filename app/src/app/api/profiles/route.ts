// /api/profiles — list and create family profiles (doc 05 §5, §7). Creating a profile never grants consent.
import { ProfileCreateZ } from "@/contracts";
import { fail, json, readJson, route } from "@/lib/server";
import { loadProfiles } from "@/lib/loaders";

export const GET = route("profiles", 60, async (_req, c) => {
  const profiles = await loadProfiles(c);
  if (!profiles) return fail(500, "db_error", "Could not load profiles.");
  return json({ profiles });
});

export const POST = route("profiles_write", 30, async (req, c) => {
  const body = ProfileCreateZ.safeParse(await readJson(req));
  if (!body.success) return fail(400, "bad_request", "Please enter a display name (up to 40 characters).");
  const existing = await c.db.from("profiles").select("id", { count: "exact", head: true }).eq("household_id", c.householdId);
  if ((existing.count ?? 0) >= 8) return fail(400, "too_many", "Up to 8 family members.");
  const ins = await c.db
    .from("profiles")
    .insert({
      household_id: c.householdId, // derived from auth.uid(), never from the body (TC-SEC-04)
      display_name: body.data.displayName,
      is_owner: (existing.count ?? 0) === 0,
      is_illustrative: body.data.isIllustrative ?? false,
    })
    .select("id")
    .single();
  if (ins.error) return fail(500, "db_error", "Could not add the profile.");
  return json({ id: ins.data.id }, 201);
});

export const DELETE = route("profiles_write", 30, async (req, c) => {
  const id = new URL(req.url).searchParams.get("id") ?? "";
  const del = await c.db.from("profiles").delete().eq("id", id).eq("household_id", c.householdId).select("id");
  if (del.error || !del.data?.length) return fail(404, "not_found", "Not found.");
  return json({ ok: true });
});
