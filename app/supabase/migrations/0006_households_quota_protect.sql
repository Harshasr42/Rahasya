-- 0006_households_quota_protect.sql — stop signed-in browsers changing their own AI quota. Needs only 0001.
-- NOT YET APPLIED: dry-run only (supabase/checks/pglite-0006.mjs). Run on Supabase only with explicit approval.
--
-- The hole: 0001's own_household policy is "for all", and Supabase grants table privileges to authenticated, so a user
-- could UPDATE households.ai_limit / ai_used / ai_window_start, INSERT a household with any ai_limit, or DELETE it and
-- start again with a fresh quota.
-- The fix is privileges only (no data, policy or function change):
--  * authenticated keeps SELECT, and INSERT of owner_id alone (what requireCaller in src/lib/server.ts does)
--  * no UPDATE, DELETE or TRUNCATE for anon or authenticated
--  * use_ai_quota() is security definer, so quota accounting still works; the service role is unchanged
--  * deleting an auth user still removes its household (foreign-key cascade)
begin;

revoke insert, update, delete, truncate on table public.households from public, anon, authenticated;
-- A table-level revoke does not remove column grants made earlier: clear them for the quota columns too.
revoke insert (id, ai_used, ai_limit, ai_window_start, created_at), update (id, owner_id, ai_used, ai_limit, ai_window_start, created_at)
  on public.households from public, anon, authenticated;
grant insert (owner_id) on public.households to authenticated;

commit;
