-- Preflight for 0005_saved_alternatives.sql. READ-ONLY: runs in a read-only transaction and changes nothing.
-- Every row must say ok = true before applying. The last rows are information only (ok is empty).
begin transaction read only;
select * from (values
  (1, 'households table exists (0001)', (to_regclass('public.households') is not null)::text, to_regclass('public.households') is not null),
  (2, 'my_household() exists', coalesce(to_regprocedure('public.my_household()')::text, 'missing'), to_regprocedure('public.my_household()') is not null),
  (3, 'my_household() is security definer',
      coalesce((select prosecdef::text from pg_proc where oid = to_regprocedure('public.my_household()')), 'missing'),
      coalesce((select prosecdef from pg_proc where oid = to_regprocedure('public.my_household()')), false)),
  (4, 'row security is on for households',
      coalesce((select relrowsecurity::text from pg_class where oid = to_regclass('public.households')), 'missing'),
      coalesce((select relrowsecurity from pg_class where oid = to_regclass('public.households')), false)),
  (5, 'saved_alternatives does NOT exist yet', coalesce(to_regclass('public.saved_alternatives')::text, 'absent'), to_regclass('public.saved_alternatives') is null),
  (6, 'the index name is free', coalesce(to_regclass('public.saved_alternatives_recent_idx')::text, 'absent'), to_regclass('public.saved_alternatives_recent_idx') is null),
  (7, 'roles anon, authenticated, service_role exist', (select count(*)::text from pg_roles where rolname in ('anon', 'authenticated', 'service_role')), (select count(*) = 3 from pg_roles where rolname in ('anon', 'authenticated', 'service_role'))),
  (8, 'info: database / user', current_database() || ' / ' || current_user, null),
  (9, 'info: log_entries (0002)', coalesce(to_regclass('public.log_entries')::text, 'absent'), null),
  (10, 'info: saved_products (0003)', coalesce(to_regclass('public.saved_products')::text, 'absent'), null),
  (11, 'info: share_links (0004)', coalesce(to_regclass('public.share_links')::text, 'absent'), null)
) as t(n, check_name, found, ok)
order by n;
rollback;
