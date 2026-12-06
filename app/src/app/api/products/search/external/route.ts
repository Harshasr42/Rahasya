// GET /api/products/search/external?q=… — an EXPLICIT "Search more sources" request (never per keystroke). Open Food
// Facts free-text search through Search-a-licious; results are candidates only (nothing is identified here: choosing
// one runs the barcode discovery). A provider failure is reported as such, never as "no results".
import { fail, json, publicRoute } from "@/lib/server";
import { searchText } from "@/lib/off";
import { normalizeQuery } from "@/contracts";
import { parseQuery } from "@/products/search";

export const GET = publicRoute("search_ext_ip", 10, async (req) => {
  const q = normalizeQuery(new URL(req.url).searchParams.get("q") ?? "");
  const parsed = parseQuery(q);
  if (parsed.kind !== "text" || [...q].length < 3) return fail(400, "bad_request", "Type at least 3 characters.");
  const r = await searchText(parsed.tokens.join(" ") || q);
  switch (r.kind) {
    case "ok":
      return json({ status: "ok", candidates: r.candidates, cached: r.cached, retrievedAt: r.retrievedAt });
    case "rate_limited":
      return fail(429, "rate_limited", "Too many lookups right now.");
    case "not_configured":
      return fail(503, "not_configured", "Wider search is not configured.");
    default:
      return fail(503, "service_unavailable", "The wider search did not answer.");
  }
});
