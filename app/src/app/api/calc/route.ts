// POST /api/calc — Family Lens on the server (doc 05 §5). Only profiles with GRANTED family_lens consent are
// calculated; pending or withdrawn profiles are excluded here, not just hidden by the UI (TC-CON-01, TC-CON-03, TC-FL-04).
import { z } from "zod";
import { QtyUnitZ } from "@/contracts";
import { fail, json, readJson, route } from "@/lib/server";
import { loadProfiles, loadScan } from "@/lib/loaders";
import { familyLens } from "@/nutrition/familyLens";

const num = z.string().trim().regex(/^\d+(\.\d+)?$/);
const PortionZ = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("servings"), count: num }),
  z.object({ kind: z.literal("quantity"), value: num, unit: QtyUnitZ }),
  z.object({ kind: z.literal("pieces"), count: num }),
  z.object({ kind: z.literal("pack"), fraction: num }),
]);
const CalcZ = z.object({
  scanId: z.string().uuid(),
  portions: z.array(z.object({ profileId: z.string().uuid(), portion: PortionZ })).max(8),
});

export const POST = route("calc", 60, async (req, c) => {
  const body = CalcZ.safeParse(await readJson(req));
  if (!body.success) return fail(400, "bad_request", "Bad request.");
  const scan = await loadScan(c, body.data.scanId);
  if (!scan) return fail(404, "not_found", "Not found.");
  const profiles = await loadProfiles(c);
  if (!profiles) return fail(500, "db_error", "Could not load profiles.");
  const consented = new Map(profiles.filter((p) => p.consent.family_lens === "granted").map((p) => [p.id, p]));
  const members = body.data.portions
    .filter((x) => consented.has(x.profileId))
    .map((x) => {
      const p = consented.get(x.profileId)!;
      return { profileId: p.id, displayName: p.displayName, isIllustrative: p.isIllustrative, portion: x.portion, targets: p.targets };
    });
  const excluded = body.data.portions.filter((x) => !consented.has(x.profileId)).map((x) => x.profileId);
  return json({ members: familyLens(scan.nutrients, members), excluded });
});
