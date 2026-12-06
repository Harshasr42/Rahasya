// GET /api/share/:token — the shared bill card, read on the server with the service role (no client can read the
// table). Unknown, malformed, expired and revoked links all answer 404, so a link's existence never leaks.
import { fail, publicRoute, serviceClient } from "@/lib/server";
import { hashToken, isTokenShape, linkState, tableMissing } from "@/lib/shareTokens";
import { CardBodyZ, renderCard } from "@/retail/billCard";

export const GET = publicRoute<{ params: Promise<{ token: string }> }>("share_read_ip", 60, async (_req, { params }) => {
  const { token } = await params;
  const gone = () => fail(404, "not_found", "This link has expired or was turned off.");
  if (!isTokenShape(token)) return gone();
  const svc = serviceClient();
  if (!svc) return fail(503, "not_configured", "Links are not available.");
  const r = await svc.from("share_links").select("payload, expires_at, revoked_at").eq("token_hash", hashToken(token)).maybeSingle();
  if (r.error) return tableMissing(r.error) ? gone() : fail(500, "db_error", "Could not open the link.");
  if (linkState(r.data, new Date()) !== "ok") return gone();
  const card = CardBodyZ.safeParse(r.data!.payload);
  return card.success ? renderCard(card.data) : gone();
});
