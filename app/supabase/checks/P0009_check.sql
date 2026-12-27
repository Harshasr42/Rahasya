-- Check for 0009_product_resolver.sql. READ-ONLY: a read-only transaction that changes nothing.
-- Run AFTER applying (on staging first). Every row's "found" must equal its "expected".
begin transaction read only;
select n, check_name, found, expected, found = expected as ok from (values
  (1,  'pg_trgm installed',                                      exists (select 1 from pg_extension where extname = 'pg_trgm'), true),
  (2,  'external_product_cache.search_text is generated',        coalesce((select is_generated = 'ALWAYS' from information_schema.columns where table_schema = 'public' and table_name = 'external_product_cache' and column_name = 'search_text'), false), true),
  (3,  'name search index present',                              to_regclass('public.external_product_cache_search_idx') is not null, true),
  (4,  'signed-in can execute find_cached_products()',           has_function_privilege('authenticated', 'public.find_cached_products(text, text, int)', 'execute'), false),
  (5,  'anon can execute find_cached_products()',                has_function_privilege('anon', 'public.find_cached_products(text, text, int)', 'execute'), false),
  (6,  'service role can execute find_cached_products()',        has_function_privilege('service_role', 'public.find_cached_products(text, text, int)', 'execute'), true),
  (7,  'signed-in can read external_product_cache',              has_table_privilege('authenticated', 'public.external_product_cache', 'select'), false),
  (8,  'anon can read contributions.ingredients_text',           has_column_privilege('anon', 'public.contributions', 'ingredients_text', 'select'), true),
  (9,  'signed-in can insert contributions.ingredients_text',    has_column_privilege('authenticated', 'public.contributions', 'ingredients_text', 'insert'), true),
  (10, 'anon can insert contributions.ingredients_text',         has_column_privilege('anon', 'public.contributions', 'ingredients_text', 'insert'), false),
  (11, 'signed-in can read contributions.contributor_id',        has_column_privilege('authenticated', 'public.contributions', 'contributor_id', 'select'), false),
  (12, 'signed-in can update contributions',                     has_table_privilege('authenticated', 'public.contributions', 'update'), false),
  (13, 'signed-in can write catalogue_versions',                 has_table_privilege('authenticated', 'public.catalogue_versions', 'insert'), false),
  (14, 'signed-in can execute consensus_pool()',                 has_function_privilege('authenticated', 'public.consensus_pool(text, numeric, text, text, text, text)', 'execute'), false),
  (15, 'service role can execute consensus_pool()',              has_function_privilege('service_role', 'public.consensus_pool(text, numeric, text, text, text, text)', 'execute'), true),
  (16, 'signed-in can execute publish_consensus()',              has_function_privilege('authenticated', 'public.publish_consensus(jsonb)', 'execute'), false),
  (17, 'service role can execute publish_consensus()',           has_function_privilege('service_role', 'public.publish_consensus(jsonb)', 'execute'), true),
  (18, 'RLS on resolver_web_checks',                             (select relrowsecurity from pg_class where oid = 'public.resolver_web_checks'::regclass), true),
  (19, 'signed-in can read resolver_web_checks',                 has_table_privilege('authenticated', 'public.resolver_web_checks', 'select'), false),
  (20, 'anon can read resolver_web_checks',                      has_table_privilege('anon', 'public.resolver_web_checks', 'select'), false)
) as t(n, check_name, found, expected)
order by n;
rollback;
