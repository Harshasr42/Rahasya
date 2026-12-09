// POST /api/products/verify — the Trust Engine (src/trust). Public: product data only, no sign-in, nothing stored or
// logged. Runs only when the user opens the source comparison.
import { fail, json, publicRoute, readJson } from "@/lib/server";
import { verify } from "@/trust/engine.server";
import { TrustRequestZ } from "@/trust/request";

export const POST = publicRoute("verify_ip", 12, async (req) => {
  const body = TrustRequestZ.safeParse(await readJson(req));
  if (!body.success) return fail(400, "bad_request", "Bad request.");
  return json(await verify(body.data, req.signal));
});
