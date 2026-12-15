// GET /api/share/:token/basket — the same shared card as JSON (for the /share/:token page) plus up to 2 same-category
// swaps from the catalogue. Same 404 rule as the PNG route: unknown, malformed, expired and revoked all look alike.
import { fail, json, publicRoute, serviceClient } from "@/lib/server";
import { loadCatalogue } from "@/lib/loaders";
import { hashToken, isTokenShape, linkState, tableMissing } from "@/lib/shareTokens";
import { CardBodyZ } from "@/retail/billCard";
import { swapsFor } from "@/retail/basketInsights";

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
  if (!card.success) return gone();
  // Swaps are a bonus: a catalogue failure just means none are shown.
  const catalogue = card.data.basket?.some((b) => b.ref) ? await loadCatalogue({ db: svc }).catch(() => null) : null;
  return json({ card: card.data, swaps: catalogue ? swapsFor(card.data, catalogue) : [] });
});
