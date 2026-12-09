// POST /api/search/pick {q, id} — the user opened catalogue product `id` from search query `q`. Public (IP-limited,
// 20/min). The server loads the product itself and stores ONLY the words of q that also occur in its brand/name/variant
// (record_pick, service role). Nothing about the user, their IP or session is stored. Fails quietly (204) on any gap.
import { z } from "zod";
import { anonClient, json, publicRoute, readJson, serviceClient } from "@/lib/server";
import { pickKey, pickTerms } from "@/products/searchPicks";

const BodyZ = z.object({ q: z.string().min(2).max(60), id: z.string().regex(/^[0-9a-f-]{36}$/i) }).strict();
const done = () => new Response(null, { status: 204, headers: { "Cache-Control": "no-store" } });

export const POST = publicRoute("search_pick_ip", 20, async (req) => {
  const b = BodyZ.safeParse(await readJson(req, 1024));
  if (!b.success) return json({ error: { code: "bad_request", message: "Bad request." } }, 400);
  const db = anonClient();
  const svc = serviceClient();
  if (!db || !svc) return done();
  const p = await db.from("catalogue_products").select("brand,name,variant").eq("id", b.data.id).maybeSingle();
  if (p.error || !p.data) return done();
  const terms = pickTerms(b.data.q, p.data as { brand: string; name: string; variant: string });
  if (terms.length) await svc.rpc("record_pick", { p_terms: terms, p_result_key: pickKey(b.data.id) });
  return done();
});
