-- Check for 0006_households_quota_protect.sql. READ-ONLY: a read-only transaction that changes nothing.
-- Run it BEFORE applying (the quota rows read "true" = the hole is open) and AFTER (they must read "false" and the
-- last three must read "true"). It touches no data.
begin transaction read only;
select * from (values
  (1, 'signed-in users can update ai_limit', has_column_privilege('authenticated', 'public.households', 'ai_limit', 'update')),
  (2, 'signed-in users can update ai_used', has_column_privilege('authenticated', 'public.households', 'ai_used', 'update')),
  (3, 'signed-in users can update ai_window_start', has_column_privilege('authenticated', 'public.households', 'ai_window_start', 'update')),
  (4, 'signed-in users can delete a household (resets the quota)', has_table_privilege('authenticated', 'public.households', 'delete')),
  (5, 'signed-in users can insert ai_limit', has_column_privilege('authenticated', 'public.households', 'ai_limit', 'insert')),
  (6, 'signed-in users can still read households', has_table_privilege('authenticated', 'public.households', 'select')),
  (7, 'signed-in users can still create a household (owner_id only)', has_column_privilege('authenticated', 'public.households', 'owner_id', 'insert')),
  (8, 'use_ai_quota() is security definer (quota still counts)', coalesce((select prosecdef from pg_proc where oid = to_regprocedure('public.use_ai_quota(uuid)')), false)),
  (9, 'info: not-signed-in users can read households', has_table_privilege('anon', 'public.households', 'select'))
) as t(n, check_name, found)
order by n;
rollback;
-- Expected after 0006: rows 1-5 false, rows 6-8 true, row 9 false.
