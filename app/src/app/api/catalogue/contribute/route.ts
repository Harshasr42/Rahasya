// POST /api/catalogue/contribute — share a product's label values with other RAHASYA users (opt-in, unticked by default).
// Signed in (route(): household from the token), 6/min and 20/day per user. The shared identity (GTIN, pack, variant
// key, market, preparation) is built and checked on the server; a missing part is refused with 400 and nothing is
// written. The row is inserted AS the caller (RLS: only as themselves, not blocked, "unconfirmed"); consensus then runs
// with the service role. Only product facts are stored: nothing about the person or their family.
import { fail, hit, json, readJson, route } from "@/lib/server";
import { validateContribution } from "@/catalogue/contribution";
import { shareContribution } from "@/catalogue/share";

export const POST = route("catalogue_contribute", 6, async (req, c) => {
  if (!(await hit(c, "catalogue_contribute_day", 86_400, 20))) return fail(429, "rate_limited", "Today's sharing limit is reached.");
  const v = validateContribution(await readJson(req, 16 * 1024));
  if (!v.ok) return fail(400, `bad_${v.reason}`, v.reason === "barcode" ? "A valid product barcode is needed." : v.reason === "pack" ? "The pack size is needed (for example 100 g)." : "Check the values.");
  const r = await shareContribution(c, v.row);
  if (r.ok) return json({ id: r.id, published: r.published }, 201);
  return r.reason === "blocked" ? fail(403, "blocked", "Sharing is turned off for this account.") : r.reason === "unavailable" ? fail(503, "unavailable", "Sharing is not available right now.") : fail(500, "db_error", "Could not share these values.");
});
