// POST /api/bill-card {facts, store} → the PNG summary card (src/retail/billCard.tsx). No customer data.
import { fail, publicRoute, readJson } from "@/lib/server";
import { CardBodyZ, renderCard } from "@/retail/billCard";

export const POST = publicRoute("bill_card_ip", 20, async (req) => {
  const body = CardBodyZ.safeParse(await readJson(req, 64 * 1024));
  if (!body.success) return fail(400, "bad_request", "Bad request.");
  return renderCard(body.data);
});
