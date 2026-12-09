-- Check for 0007_shared_catalogue.sql. READ-ONLY: a read-only transaction that changes nothing.
-- Run AFTER applying (on staging first). Every row's "found" must equal its "expected".
begin transaction read only;
select n, check_name, found, expected, found = expected as ok from (values
  (1,  'RLS on contributors',                                   (select relrowsecurity from pg_class where oid = 'public.contributors'::regclass), true),
  (2,  'RLS on contributions',                                  (select relrowsecurity from pg_class where oid = 'public.contributions'::regclass), true),
  (3,  'RLS on catalogue_versions',                             (select relrowsecurity from pg_class where oid = 'public.catalogue_versions'::regclass), true),
  (4,  'RLS on version_evidence',                               (select relrowsecurity from pg_class where oid = 'public.version_evidence'::regclass), true),
  (5,  'RLS on version_reviews',                                (select relrowsecurity from pg_class where oid = 'public.version_reviews'::regclass), true),
  (6,  'RLS on search_picks',                                   (select relrowsecurity from pg_class where oid = 'public.search_picks'::regclass), true),
  (7,  'anon can read contributions.contributor_id',            has_column_privilege('anon', 'public.contributions', 'contributor_id', 'select'), false),
  (8,  'signed-in can read contributions.contributor_id',       has_column_privilege('authenticated', 'public.contributions', 'contributor_id', 'select'), false),
  (9,  'anon can read contributions.nutrients',                 has_column_privilege('anon', 'public.contributions', 'nutrients', 'select'), true),
  (10, 'signed-in can insert contributions.status',             has_column_privilege('authenticated', 'public.contributions', 'status', 'insert'), false),
  (11, 'signed-in can update contributions',                    has_table_privilege('authenticated', 'public.contributions', 'update'), false),
  (12, 'signed-in can delete contributions',                    has_table_privilege('authenticated', 'public.contributions', 'delete'), false),
  (13, 'anon can insert contributions',                         has_table_privilege('anon', 'public.contributions', 'insert'), false),
  (14, 'signed-in can write catalogue_versions',                has_table_privilege('authenticated', 'public.catalogue_versions', 'insert'), false),
  (15, 'anon can read catalogue_versions',                      has_table_privilege('anon', 'public.catalogue_versions', 'select'), true),
  (16, 'signed-in can read version_evidence',                   has_table_privilege('authenticated', 'public.version_evidence', 'select'), false),
  (17, 'signed-in can read catalogue_version_status',           has_table_privilege('authenticated', 'public.catalogue_version_status', 'select'), false),
  (18, 'signed-in can read search_picks',                       has_table_privilege('authenticated', 'public.search_picks', 'select'), false),
  (19, 'anon can read search_picks',                            has_table_privilege('anon', 'public.search_picks', 'select'), false),
  (20, 'catalogue_versions immutability trigger present',       exists (select 1 from pg_trigger where tgrelid = 'public.catalogue_versions'::regclass and tgname = 'catalogue_versions_no_change'), true),
  (21, 'my_contributor() is security definer',                  coalesce((select prosecdef from pg_proc where oid = to_regprocedure('public.my_contributor()')), false), true),
  (22, 'anon can execute my_contributor()',                     has_function_privilege('anon', 'public.my_contributor()', 'execute'), false),
  (23, 'signed-in can execute my_contributions()',              has_function_privilege('authenticated', 'public.my_contributions()', 'execute'), true),
  (24, 'signed-in can execute record_pick()',                   has_function_privilege('authenticated', 'public.record_pick(text[], text)', 'execute'), false),
  (25, 'signed-in can execute publish_consensus()',             has_function_privilege('authenticated', 'public.publish_consensus(jsonb)', 'execute'), false),
  (26, 'signed-in can execute consensus_pool()',                has_function_privilege('authenticated', 'public.consensus_pool(text, numeric, text, text, text, text)', 'execute'), false),
  (27, 'service role can execute publish_consensus()',          has_function_privilege('service_role', 'public.publish_consensus(jsonb)', 'execute'), true),
  (28, 'external_product_cache.licence column present',         exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'external_product_cache' and column_name = 'licence'), true),
  (29, 'signed-in can read external_product_cache',             has_table_privilege('authenticated', 'public.external_product_cache', 'select'), false)
) as t(n, check_name, found, expected)
order by n;
rollback;
