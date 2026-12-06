// POST /api/share/revoke {token} — the owner turns a link off. Owner-checked on the server (owner_id = caller).
import { z } from "zod";
import { fail, json, readJson, route, serviceClient } from "@/lib/server";
import { hashToken, isTokenShape, tableMissing } from "@/lib/shareTokens";

export const POST = route("share_revoke", 20, async (req, c) => {
  const body = z.object({ token: z.string().refine(isTokenShape) }).strict().safeParse(await readJson(req, 1024));
  if (!body.success) return fail(400, "bad_request", "Bad request.");
  const svc = serviceClient();
  if (!svc) return fail(503, "not_configured", "Links are not available.");
  const r = await svc
    .from("share_links")
    .update({ revoked_at: new Date().toISOString() })
    .eq("token_hash", hashToken(body.data.token))
    .eq("owner_id", c.userId)
    .is("revoked_at", null)
    .select("token_hash");
  if (r.error) return tableMissing(r.error) ? fail(404, "not_found", "Not found.") : fail(500, "db_error", "Could not turn the link off.");
  return r.data.length ? json({ revoked: true }) : fail(404, "not_found", "Not found.");
});
