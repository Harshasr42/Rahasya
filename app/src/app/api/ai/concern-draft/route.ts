// POST /api/ai/concern-draft {facts[], userText, categoryLabel} → {draft, source: "ai" | "template", reason?}.
// Works before sign-in with the standard template; the AI is used only for a signed-in caller with daily household
// quota left. Per-IP rate-limited, size-capped, Zod-validated. The AI text is never trusted: it
// must pass guardDraft (no invented numbers, no submission/verdict wording) or the deterministic template is used.
import { z } from "zod";
import { fail, json, optionalCaller, publicRoute, readJson, spendAiQuota } from "@/lib/server";
import { concernDraftAi } from "@/lib/concernAi";
import { guardDraft, templateDraft } from "@/nutrition/concernDraft";

const BodyZ = z
  .object({
    facts: z.array(z.string().max(700)).min(1).max(15),
    userText: z.string().max(600),
    categoryLabel: z.string().min(1).max(80),
    notAvailable: z.string().min(1).max(40),
  })
  .strict();

export const POST = publicRoute("concern_ai_ip", 6, async (req) => {
  const body = BodyZ.safeParse(await readJson(req, 16 * 1024));
  if (!body.success) return fail(400, "bad_request", "Bad request.");
  const input = { facts: body.data.facts, userText: body.data.userText, categoryLabel: body.data.categoryLabel };
  const template = () => templateDraft(input, body.data.notAvailable);
  const caller = await optionalCaller(req);
  if (!caller) return json({ draft: template(), source: "template", reason: "sign_in" });
  if ((await spendAiQuota(caller)) !== "ok") return json({ draft: template(), source: "template", reason: "quota" });
  const ai = await concernDraftAi(input.facts, input.categoryLabel);
  if (!ai.ok) return json({ draft: template(), source: "template", reason: ai.reason });
  const g = guardDraft(ai.draft, input);
  return g.ok ? json({ draft: ai.draft.trim(), source: "ai" }) : json({ draft: template(), source: "template", reason: g.reason });
});
