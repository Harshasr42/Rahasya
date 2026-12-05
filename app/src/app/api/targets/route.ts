// /api/targets — an adult's own daily target (doc 03 §5.6). Only used for "% of your own target".
import { TargetZ } from "@/contracts";
import { fail, json, readJson, route } from "@/lib/server";

export const POST = route("targets", 30, async (req, c) => {
  const body = TargetZ.safeParse(await readJson(req));
  if (!body.success) return fail(400, "bad_request", "Enter a positive amount with its unit, per day.");
  const own = await c.db.from("profiles").select("id").eq("id", body.data.profileId).eq("household_id", c.householdId).maybeSingle();
  if (!own.data) return fail(404, "not_found", "Not found.");
  const r = await c.db.from("user_targets").upsert(
    {
      profile_id: body.data.profileId,
      nutrient_id: body.data.nutrientId,
      value: body.data.value,
      unit: body.data.unit,
      time_basis: body.data.timeBasis,
      origin: "user_target",
    },
    { onConflict: "profile_id,nutrient_id" },
  );
  if (r.error) return fail(500, "db_error", "Could not save the target.");
  return json({ ok: true });
});

export const DELETE = route("targets", 30, async (req, c) => {
  const u = new URL(req.url);
  const profileId = u.searchParams.get("profileId") ?? "";
  const nutrientId = u.searchParams.get("nutrientId") ?? "";
  const own = await c.db.from("profiles").select("id").eq("id", profileId).eq("household_id", c.householdId).maybeSingle();
  if (!own.data) return fail(404, "not_found", "Not found.");
  const r = await c.db.from("user_targets").delete().eq("profile_id", profileId).eq("nutrient_id", nutrientId);
  if (r.error) return fail(500, "db_error", "Could not remove the target.");
  return json({ ok: true });
});
