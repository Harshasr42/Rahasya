-- Rollback for 0006_households_quota_protect.sql: restores Supabase's default table privileges. REOPENS the quota
-- hole. No data is touched.
begin;
revoke insert (owner_id) on public.households from authenticated;
grant insert, update, delete, truncate on table public.households to anon, authenticated;
commit;
