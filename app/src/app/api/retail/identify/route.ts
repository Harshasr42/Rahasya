// POST /api/retail/identify — bill line NAMES → product candidates (catalogue, then Open Food Facts text search).
// Signed-in only (route(): household from the token), per-user 6/min + 60/day, per-IP 10/min, ≤ 40 lines of ≤ 60 chars.
// Accepts names, suggested readings, printed pack sizes and the is-food hint only: no prices, family or customer data
// (unknown keys are refused). No AI call, so the AI quota is untouched. OFF searches share Retail's reserved 3/min.
// Candidates identify nothing: the user confirms each one in the app.
import { z } from "zod";
import { anonClient, clientIp, fail, hit, hitIp, json, memoryHitIp, readJson, route } from "@/lib/server";
import { searchTextRetail } from "@/lib/off";
import { queryCatalogue } from "@/products/catalogueSearch";
import { parseQuery } from "@/products/search";
import { identifyBill, type IdentifyDeps } from "@/retail/billIdentify";

const Text = z.string().trim().min(1).max(60).regex(/^[^\u0000-\u001f<>]*$/);
const BodyZ = z
  .object({
    lines: z
      .array(z.object({ name: Text, suggestedName: Text.nullable().optional(), packText: Text.nullable().optional(), isFood: z.boolean().nullable().optional() }).strict())
      .min(1)
      .max(40),
  })
  .strict();

async function ipAllowed(req: Request): Promise<boolean> {
  try {
    return await hitIp(clientIp(req), "retail_identify_ip", 60, 10);
  } catch {
    return memoryHitIp(clientIp(req), "retail_identify_ip", 60, 10);
  }
}

export const POST = route("retail_identify", 6, async (req, c) => {
  if (!(await ipAllowed(req))) return fail(429, "rate_limited", "Too many requests. Please wait a minute.");
  if (!(await hit(c, "retail_identify_day", 86_400, 60))) return fail(429, "rate_limited", "Today's limit for matching bill items is reached.");
  const parsed = BodyZ.safeParse(await readJson(req, 16 * 1024));
  if (!parsed.success) return fail(400, "bad_request", "Send up to 40 item names.");
  const db = anonClient();
  const deps: IdentifyDeps = {
    async catalogue(q) {
      const pq = parseQuery(q);
      if (!db || pq.kind !== "text") return pq.kind === "text" ? null : [];
      const r = await queryCatalogue(db, pq);
      return r.kind === "ok" ? r.ranked.slice(0, 10).map((x) => x.product) : null;
    },
    async off(q) {
      const r = await searchTextRetail(q);
      if (r.kind === "ok") return { kind: "ok", candidates: r.candidates };
      return { kind: "busy" }; // rate limit, outage or unrecognised answer: retry later, never "not found"
    },
  };
  const lines = parsed.data.lines.map((l) => ({ name: l.name, suggestedName: l.suggestedName ?? null, packText: l.packText ?? null, isFood: l.isFood ?? null }));
  return json({ results: await identifyBill(lines, deps, 2) });
});
