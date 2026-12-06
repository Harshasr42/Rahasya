// GET /api/products/barcode/:code — multi-source discovery (src/products/discover.server.ts). The curated catalogue and
// Open Food Facts are asked in parallel; every hit is a CANDIDATE that is classified against the scan (exact / likely /
// ambiguous / different variant, pack or market / insufficient). Public (no sign-in): public product data only.
// A failed source is never reported as "not found": 404 means every eligible source answered and none matched.
import { json, publicRoute } from "@/lib/server";
import { discover } from "@/products/discover.server";
import { shapeDiscovery } from "@/products/response";

export const GET = publicRoute<{ params: Promise<{ code: string }> }>("barcode_ip", 30, async (req, { params }) => {
  const { code } = await params;
  const { status, body } = shapeDiscovery(await discover(code, { signal: req.signal }));
  return json(body, status);
});
