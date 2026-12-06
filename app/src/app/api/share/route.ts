// POST /api/share — make a secure, expiring link to a bill summary card (migration 0004). Signed-in callers only
// (S4: bearer JWT verified on the server, per-user rate limit). Only the token's SHA-256 is stored; the token is
// returned once. Bill facts only — validated by the same schema as the card.
import { z } from "zod";
import { fail, json, readJson, route, serviceClient } from "@/lib/server";
import { expiryFrom, hashToken, newToken, tableMissing } from "@/lib/shareTokens";
import { CardBodyZ } from "@/retail/billCard";

export const POST = route("share_create", 10, async (req, c) => {
  const body = z.object({ card: CardBodyZ }).strict().safeParse(await readJson(req, 64 * 1024));
  if (!body.success) return fail(400, "bad_request", "Bad request.");
  const svc = serviceClient();
  if (!svc) return fail(503, "not_configured", "Links are not available.");
  const token = newToken();
  const now = new Date();
  const expiresAt = expiryFrom(now).toISOString();
  const r = await svc.from("share_links").insert({ token_hash: hashToken(token), owner_id: c.userId, kind: "bill_card", payload: body.data.card, created_at: now.toISOString(), expires_at: expiresAt });
  if (r.error) return tableMissing(r.error) ? fail(503, "not_enabled", "Private links are not switched on yet.") : fail(500, "db_error", "Could not make the link.");
  return json({ path: `/api/share/${token}`, expiresAt }, 201);
});
