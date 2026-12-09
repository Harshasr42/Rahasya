-- Rollback for 0007_shared_catalogue.sql. DESTROYS every contribution, community version, review and search pick.
-- Take a backup first. The external_product_cache rows stay (only the added columns are dropped).
begin;
drop function if exists public.record_pick(text[], text);
drop function if exists public.publish_consensus(jsonb);
drop function if exists public.consensus_pool(text, numeric, text, text, text, text);
drop function if exists public.delete_my_contributions();
drop function if exists public.my_contributions();
drop function if exists public.my_contributor();
drop view if exists public.catalogue_version_status;
drop table if exists public.search_picks;
drop table if exists public.version_reviews;
drop table if exists public.version_evidence;
drop table if exists public.catalogue_versions;
drop function if exists public.catalogue_versions_immutable();
drop table if exists public.contributions;
drop table if exists public.contributors;
drop index if exists public.external_product_cache_barcode_idx;
alter table public.external_product_cache drop column if exists licence, drop column if exists name, drop column if exists brand, drop column if exists barcode;
commit;
