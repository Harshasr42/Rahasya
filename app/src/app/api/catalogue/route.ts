// GET /api/catalogue — real, double-transcribed catalogue (public read). Categories feed the "what kind of product" picker.
import { fail, json, route } from "@/lib/server";
import { loadCatalogue } from "@/lib/loaders";

export const GET = route("catalogue", 60, async (_req, c) => {
  const products = await loadCatalogue(c);
  if (!products) return fail(500, "db_error", "Could not load the catalogue.");
  return json({ products });
});
