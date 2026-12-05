// POST /api/products/compare {barcode, goal} — alternatives for an Open Food Facts product: same exact category tag,
// India country tag, community data ranked LOCALLY with the deterministic engine (direction per goal, same basis
// and unit only). Curated catalogue records in the same category join as their own group. Public data only.
import { z } from "zod";
import { fail, json, publicRoute, readJson, anonClient } from "@/lib/server";
import { CATALOGUE_SELECT, rowToCatalogue, type CatalogueRow } from "@/lib/catalogueRows";
import { lookupBarcode, searchCategory } from "@/lib/off";
import { compareWithCommunity } from "@/lib/off/candidates";
import { GOALS } from "@/nutrition/alternatives";

const BodyZ = z.object({ barcode: z.string().regex(/^\d{8,14}$/), goal: z.enum(GOALS) });

export const POST = publicRoute("compare_ip", 12, async (req) => {
  const body = BodyZ.safeParse(await readJson(req));
  if (!body.success) return fail(400, "bad_request", "Bad request.");
  const off = await lookupBarcode(body.data.barcode);
  if (off.kind !== "ok" && off.kind !== "incomplete") {
    const status = off.kind === "rate_limited" ? 429 : off.kind === "service_unavailable" ? 503 : off.kind === "not_found" ? 404 : 502;
    return fail(status, off.kind, "Could not load the product.");
  }
  if (!off.data) return fail(422, "incomplete", "No nutrition data.");
  const d = off.data;
  const db = anonClient();
  const cat = db ? await db.from("catalogue_products").select(CATALOGUE_SELECT) : null;
  const curated = cat && !cat.error ? (cat.data as unknown as CatalogueRow[]).map(rowToCatalogue) : [];
  const out = await compareWithCommunity(
    { id: `off:${body.data.barcode}`, name: d.product.name, brand: d.product.brand, variant: d.product.variant, categoryTags: d.product.categoryTags ?? [], nutrients: d.nutrients },
    body.data.goal,
    curated,
    searchCategory,
  );
  switch (out.kind) {
    case "ok": {
      const r = out.result;
      return json({
        status: r.status,
        candidates: r.status === "ok" ? r.candidates.slice(0, 5) : [],
        rejectedCount: r.rejected.length,
        coverage: out.coverage,
        basis: out.basis,
        categoryTag: out.categoryTag,
      });
    }
    case "no_category":
      return json({ status: "none", reason: "no_category", candidates: [], coverage: [] });
    case "no_goal_value":
      return json({ status: "none", reason: "no_goal_value", candidates: [], coverage: [] });
    case "rate_limited":
      return fail(429, "rate_limited", "Too many lookups right now.");
    case "service_unavailable":
      return fail(503, "service_unavailable", "Open Food Facts is temporarily unavailable.");
    default:
      return fail(502, "unavailable", "Could not reach the product database.");
  }
});
