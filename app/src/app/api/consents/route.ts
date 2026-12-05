// POST /api/consents — self-attested consent step (doc 06 §4, TC-CON-01..05).
// Writes go only through set_consent(): the adult types their own display name; method + timestamps recorded.
import { ConsentZ } from "@/contracts";
import { fail, json, readJson, route } from "@/lib/server";

export const POST = route("consents", 30, async (req, c) => {
  const body = ConsentZ.safeParse(await readJson(req));
  if (!body.success) return fail(400, "bad_request", "The person must agree for themselves.");
  const r = await c.db.rpc("set_consent", {
    p_profile: body.data.profileId,
    p_scope: body.data.scope,
    p_action: body.data.action,
    p_attested_name: body.data.attestedName,
  });
  if (r.error) {
    if (r.error.message.includes("attestation_mismatch")) return fail(403, "attestation_mismatch", "The name typed must be the person's own display name.");
    if (r.error.message.includes("not_found")) return fail(404, "not_found", "Not found.");
    return fail(500, "db_error", "Could not record consent.");
  }
  return json({ consent: r.data });
});
