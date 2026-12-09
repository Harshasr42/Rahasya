// /api/saved — saved alternatives and feedback (supabase/migrations/0005). The household comes from the token only,
// RLS applies, and a database that is not set up says so: nothing is ever pretended to be saved.
import { z } from "zod";
import { fail, json, readJson, route, type Caller } from "@/lib/server";
import { FeedbackZ, MAX_SNAPSHOT_BYTES, rowKey, snapshotBytes, SnapshotZ, type SavedItem } from "@/saved/snapshot";

const COLS = "id,snapshot,saved_at,feedback";
const PostZ = z.strictObject({ snapshot: SnapshotZ, saved: z.boolean(), feedback: FeedbackZ.nullable().optional() });
const PatchZ = z.strictObject({ id: z.string().uuid(), feedback: FeedbackZ.nullable() });
const DeleteZ = z.strictObject({ id: z.string().uuid() });

type Row = { id: string; snapshot: unknown; saved_at: string | null; feedback: SavedItem["feedback"] };
const item = (r: Row) => ({ id: r.id, snapshot: r.snapshot, savedAt: r.saved_at, feedback: r.feedback });

/** The table is missing until 0005 is applied. */
const dbFail = (error: { code?: string }) =>
  error.code === "42P01" || error.code === "PGRST205" ? fail(503, "not_ready", "Saving is not set up yet.") : fail(500, "db_error", "Could not reach your saved items.");

const table = (c: Caller) => c.db.from("saved_alternatives");

export const GET = route("saved", 60, async (_req, c) => {
  const r = await table(c).select(COLS).eq("household_id", c.householdId).order("saved_at", { ascending: false, nullsFirst: false }).limit(200);
  if (r.error) return dbFail(r.error);
  // A row that no longer parses (older shape) is left out rather than shown wrongly.
  return json({ items: (r.data as Row[]).filter((x) => SnapshotZ.safeParse(x.snapshot).success).map(item) });
});

export const POST = route("saved", 30, async (req, c) => {
  // Read well past the limit, so an oversized snapshot is named as such instead of "bad request".
  const body = PostZ.safeParse(await readJson(req, 128 * 1024));
  if (!body.success || (!body.data.saved && !body.data.feedback)) return fail(400, "bad_request", "Bad request.");
  const { snapshot, saved, feedback } = body.data;
  if (snapshotBytes(snapshot) > MAX_SNAPSHOT_BYTES) return fail(413, "snapshot_too_large", "This comparison is too large to save (limit 32 KB).");
  const key = rowKey(snapshot);
  const write = async () => {
    const found = await table(c).select(COLS).match({ household_id: c.householdId, ...key }).maybeSingle();
    if (found.error) return { error: found.error, row: null, created: false };
    const old = found.data as Row | null;
    const now = new Date().toISOString();
    const r = old
      ? await table(c)
          .update({
            // The snapshot is what was true when saved: feedback alone never replaces it.
            ...(saved && !old.saved_at ? { saved_at: now, snapshot } : {}),
            ...(feedback !== undefined ? { feedback } : {}),
            updated_at: now,
          })
          .eq("id", old.id)
          .eq("household_id", c.householdId)
          .select(COLS)
          .single()
      : await table(c)
          .insert({ household_id: c.householdId, ...key, snapshot, saved_at: saved ? now : null, feedback: feedback ?? null })
          .select(COLS)
          .single();
    return { error: r.error, row: r.data as Row | null, created: !old };
  };
  let r = await write();
  // A second request for the same row got there first (double tap): it exists now, so apply this one as an update.
  if (r.error?.code === "23505") r = await write();
  if (r.error) return dbFail(r.error);
  return json({ item: item(r.row!) }, r.created ? 201 : 200);
});

/** Clear one of "saved" or "feedback"; a row with neither is removed. */
async function clear(c: Caller, id: string, change: { saved_at?: null; feedback?: SavedItem["feedback"] }): Promise<Response> {
  const found = await table(c).select(COLS).eq("id", id).eq("household_id", c.householdId).maybeSingle();
  if (found.error) return dbFail(found.error);
  if (!found.data) return fail(404, "not_found", "Not found.");
  const next = { ...(found.data as Row), ...change };
  const r =
    next.saved_at === null && next.feedback === null
      ? await table(c).delete().eq("id", id).eq("household_id", c.householdId)
      : await table(c).update({ ...change, updated_at: new Date().toISOString() }).eq("id", id).eq("household_id", c.householdId);
  if (r.error) return dbFail(r.error);
  return json({ ok: true });
}

export const PATCH = route("saved", 30, async (req, c) => {
  const body = PatchZ.safeParse(await readJson(req));
  return body.success ? clear(c, body.data.id, { feedback: body.data.feedback }) : fail(400, "bad_request", "Bad request.");
});

export const DELETE = route("saved", 30, async (req, c) => {
  const body = DeleteZ.safeParse(await readJson(req));
  return body.success ? clear(c, body.data.id, { saved_at: null }) : fail(400, "bad_request", "Bad request.");
});
