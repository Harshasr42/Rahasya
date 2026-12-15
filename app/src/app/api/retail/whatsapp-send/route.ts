// POST /api/retail/whatsapp-send {to, token, consent} — OPTIONAL auto-send of the share link to a customer who agreed.
// Strictly send-only: the number is used for this one request and is never logged, stored or echoed back. The text is
// composed here from the link, so the route cannot be used to send arbitrary messages. Off (503) unless both
// WHATSAPP_TOKEN and WHATSAPP_PHONE_NUMBER_ID are set. Signed-in callers only, per-user rate limit (route()).
import { z } from "zod";
import { fail, json, readJson, route } from "@/lib/server";
import { sendText } from "@/lib/whatsappApi";
import { normalisePhone } from "@/retail/basket";
import { isTokenShape } from "@/lib/shareTokens";

const BodyZ = z.object({ to: z.string().min(10).max(20), token: z.string().refine(isTokenShape), consent: z.literal(true) }).strict();

export const POST = route("retail_wa_send", 10, async (req) => {
  if (!process.env.WHATSAPP_TOKEN || !process.env.WHATSAPP_PHONE_NUMBER_ID) return fail(503, "not_enabled", "Automatic sending is not switched on.");
  const body = BodyZ.safeParse(await readJson(req, 2 * 1024));
  const to = body.success ? normalisePhone(body.data.to) : null;
  if (!body.success || !to) return fail(400, "bad_request", "Bad request.");
  const link = `${new URL(req.url).origin}/share/${body.data.token}`;
  const sent = await sendText(to, `Your RAHASYA nutrition summary: ${link}\nThis link turns off by itself in 7 days.`);
  return sent ? json({ sent: true }) : fail(502, "send_failed", "The message could not be sent.");
});
