// POST /api/ai/bill-summary {facts} → validated insights or the labelled deterministic template.
// Facts only (no customer data, no prices). Open to everyone for the standard template; the AI is used only for a
// signed-in caller with daily household quota left. Per-IP rate-limited, body-size capped and Zod-validated. AI output is never trusted: see validateInsights.
import { z } from "zod";
import { fail, json, optionalCaller, publicRoute, readJson, spendAiQuota } from "@/lib/server";
import { billInsightsAi } from "@/lib/billAi";
import { FACT_NUTRIENTS, type BillFact } from "@/retail/billFacts";
import { templateSummary, validateInsights } from "@/retail/billInsights";

const id = z.string().regex(/^f\d{1,3}$/);
const item = z.string().min(1).max(120);
const nutrient = z.enum(FACT_NUTRIENTS);
const num = z.string().regex(/^\d{1,7}(\.\d{1,3})?$/);
const display = z.string().max(40);
const FactZ = z.discriminatedUnion("kind", [
  z.object({ id, kind: z.literal("item_amount"), item, nutrientId: nutrient, value: num, unit: z.enum(["g", "mg"]), display, qty: z.number().int().min(1).max(99) }),
  z.object({ id, kind: z.literal("basket_total"), nutrientId: nutrient, value: num, unit: z.enum(["g", "mg"]), display, knownItems: z.number().int().min(0).max(500), missingItems: z.number().int().min(0).max(500) }),
  z.object({ id, kind: z.literal("missing"), item, nutrientId: nutrient.nullable() }),
  z.object({ id, kind: z.literal("suspicious"), item }),
]);
const BodyZ = z.object({ facts: z.array(FactZ).min(1).max(200) });

export const POST = publicRoute("bill_ai_ip", 10, async (req) => {
  const body = BodyZ.safeParse(await readJson(req, 64 * 1024));
  if (!body.success) return fail(400, "bad_request", "Bad request.");
  const facts = body.data.facts as BillFact[];
  const caller = await optionalCaller(req);
  if (!caller || (await spendAiQuota(caller)) !== "ok") return json({ summary: templateSummary(facts, "ai_unavailable"), ai: { reason: caller ? "quota" : "sign_in" } });
  const ai = await billInsightsAi(facts);
  if (!ai.ok) return json({ summary: templateSummary(facts, "ai_unavailable"), ai: { reason: ai.reason } });
  return json({ summary: validateInsights(ai.output, facts), ai: { model: ai.model } });
});
