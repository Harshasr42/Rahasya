// POST /api/products/batch {codes} — up to 80 barcodes for the customer's basket page, through the same discovery as the
// barcode route. Public product data only: barcodes in, records out, nothing stored or logged.
// "none" is said only when every source answered. A limit, an outage or running out of time is "busy": ask again.
import { z } from "zod";
import { fail, json, publicRoute, readJson } from "@/lib/server";
import { discover } from "@/products/discover.server";
import { shapeDiscovery } from "@/products/response";
import { runQueue } from "@/retail/basket";
import { ITEMS_MAX } from "@/retail/basketCode";

const BodyZ = z.object({ codes: z.array(z.string().regex(/^\d{8,14}$/)).min(1).max(ITEMS_MAX) }).strict();
const LIMIT_MS = 8000;
type Result = { code: string; k: "none" | "busy" | "bad" } | { code: string; k: "found"; body: unknown };

export const POST = publicRoute("products_batch_ip", 20, async (req) => {
  const parsed = BodyZ.safeParse(await readJson(req, 4096));
  if (!parsed.success) return fail(400, "bad_request", `Send 1 to ${ITEMS_MAX} barcodes.`);
  const codes = [...new Set(parsed.data.codes)];
  const signal = AbortSignal.any([req.signal, AbortSignal.timeout(LIMIT_MS)]);
  const results = new Map<string, Result>();
  await runQueue(
    codes,
    async (code) => {
      if (signal.aborted) return;
      const d = await discover(code, { signal }).catch(() => null);
      if (d?.kind === "found") results.set(code, { code, k: "found", body: shapeDiscovery(d).body });
      else if (d?.kind === "none") results.set(code, { code, k: "none" });
      else if (d?.kind === "bad_barcode") results.set(code, { code, k: "bad" });
    },
    4,
  );
  return json({ results: codes.map((code): Result => results.get(code) ?? { code, k: "busy" }) });
});
