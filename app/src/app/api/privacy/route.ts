// /api/privacy — export or delete what the server keeps for the caller's household. Everything runs AS the caller
// (RLS) and is also scoped by the household from the token. The household row itself stays: it holds the daily AI
// quota, and deleting it would reset that quota (see migration 0006). Share links (0004) are owner-checked with the
// service role, as in /api/share. Tables from migrations that are not applied are reported as skipped.
import { fail, json, route, serviceClient } from "@/lib/server";

const MAX_ROWS = 1000;
/** Order matters for delete: children of scans and profiles first. Cascades cover scan_nutrients, consents, targets. */
const TABLES = [
  { table: "saved_alternatives", columns: "*" },
  { table: "saved_products", columns: "*" },
  { table: "log_entries", columns: "*" },
  { table: "extract_idempotency", columns: "key,scan_id,created_at" },
  { table: "list_items", columns: "*" },
  { table: "scans", columns: "*,scan_nutrients(*)" },
  { table: "profiles", columns: "*,consents(*),user_targets(*)" },
] as const;

type DbError = { code?: string; message?: string };
const missing = (e: DbError) => e.code === "42P01" || e.code === "PGRST205";

const links = () => serviceClient()?.from("share_links") ?? null;
/** 0007 not applied yet: the function or table does not exist. */
const absent = (e: DbError) => missing(e) || e.code === "PGRST202" || e.code === "42883";

export const GET = route("privacy_export", 6, async (_req, c) => {
  const data: Record<string, unknown[]> = {};
  const truncated: string[] = [];
  for (const { table, columns } of TABLES) {
    const r = await c.db.from(table).select(columns).eq("household_id", c.householdId).limit(MAX_ROWS);
    if (r.error) {
      if (missing(r.error)) continue;
      return fail(500, "db_error", "Could not read your data. Nothing was exported.");
    }
    data[table] = r.data;
    if (r.data.length === MAX_ROWS) truncated.push(table);
  }
  const mine = await links()?.select("kind,payload,created_at,expires_at,revoked_at").eq("owner_id", c.userId).limit(MAX_ROWS);
  if (mine && !mine.error) data.share_links = mine.data;
  // Shared catalogue (0007): your anonymous contributor id and every entry you shared.
  const who = await c.db.from("contributors").select("id,created_at,blocked_at").limit(1);
  const shared = await c.db.rpc("my_contributions");
  if (who.error && !absent(who.error)) return fail(500, "db_error", "Could not read your data. Nothing was exported.");
  if (shared.error && !absent(shared.error)) return fail(500, "db_error", "Could not read your data. Nothing was exported.");
  if (!who.error) data.contributor = who.data;
  if (!shared.error) data.contributions = shared.data as unknown[];
  return json({ exportedAt: new Date().toISOString(), data, truncated });
});

export const DELETE = route("privacy_delete", 6, async (_req, c) => {
  const deleted: string[] = [];
  const failed: string[] = [];
  for (const { table } of TABLES) {
    const r = await c.db.from(table).delete().eq("household_id", c.householdId);
    if (!r.error) deleted.push(table);
    else if (!missing(r.error)) failed.push(table);
  }
  const mine = await links()?.update({ revoked_at: new Date().toISOString(), payload: {} }).eq("owner_id", c.userId);
  if (mine && !mine.error) deleted.push("share_links");
  else if (mine?.error && !missing(mine.error)) failed.push("share_links");
  // Shared catalogue: your entries, their evidence links and your contributor row. Published versions keep only
  // product facts and the counts they were published with; nothing in them points back to you.
  const shared = await c.db.rpc("delete_my_contributions");
  if (!shared.error) deleted.push("contributions");
  else if (!absent(shared.error)) failed.push("contributions");
  return json({ deleted, failed });
});
