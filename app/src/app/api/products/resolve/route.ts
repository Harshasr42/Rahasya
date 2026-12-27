// POST /api/products/resolve {barcode, web?} — one barcode through the resolver's layers. Always 200 with a next step:
// a barcode nobody knows answers "photograph the label", never "not found". Public for the free sources; the paid web
// step (web: true) needs a sign-in, quota and the daily cap (nutrition-resolver/server.ts).
import { z } from "zod";
import { fail, json, optionalCaller, publicRoute, readJson } from "@/lib/server";
import { resolve } from "@/lib/nutrition-resolver/server";
import { resolvedView } from "@/lib/nutrition-resolver/view";

export const maxDuration = 30;
const BodyZ = z.strictObject({ barcode: z.string().trim().min(1).max(20), web: z.boolean().optional() });

export const POST = publicRoute("resolve_ip", 30, async (req) => {
  const b = BodyZ.safeParse(await readJson(req, 1024));
  if (!b.success) return fail(400, "bad_request", "Send one barcode.");
  const caller = req.headers.get("authorization") ? await optionalCaller(req) : null;
  return json(resolvedView(await resolve({ ...b.data, signal: req.signal }, caller)));
});
