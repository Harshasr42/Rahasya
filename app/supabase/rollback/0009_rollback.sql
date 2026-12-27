-- Rollback for 0009_product_resolver.sql. LOSES the shared label text and the list of barcodes already searched on the web.
-- Contributions, versions and cached products stay; consensus_pool() and publish_consensus() go back to their 0007 form.
-- pg_trgm stays installed: something else may use it. Run this BEFORE 0007_rollback.sql when undoing both.
begin;

drop function if exists public.find_cached_products(text, text, int);
drop table if exists public.resolver_web_checks;

drop function if exists public.consensus_pool(text, numeric, text, text, text, text);
create function public.consensus_pool(p_barcode text, p_pack_qty numeric, p_pack_unit text, p_variant_key text, p_market text, p_preparation text)
returns table (id uuid, contributor_id uuid, created_at timestamptz, account_created_at timestamptz, blocked boolean, status text, name text, brand text, variant text, category_tags text[], nutrients jsonb)
language sql stable security definer set search_path = public, pg_temp as $$
  select k.id, k.contributor_id, k.created_at, u.created_at, c.blocked_at is not null, k.status, k.name, k.brand, k.variant, k.category_tags, k.nutrients
  from public.contributions k
  join public.contributors c on c.id = k.contributor_id
  join auth.users u on u.id = c.user_id
  where k.barcode = p_barcode and k.pack_qty = p_pack_qty and k.pack_unit = p_pack_unit and k.variant_key = p_variant_key
    and k.market = p_market and k.preparation = p_preparation
  order by k.created_at
$$;
revoke execute on function public.consensus_pool(text, numeric, text, text, text, text) from public, anon, authenticated;
grant execute on function public.consensus_pool(text, numeric, text, text, text, text) to service_role;

create or replace function public.publish_consensus(p jsonb) returns uuid
language plpgsql security definer set search_path = public, pg_temp as $$
declare k jsonb := p -> 'key'; v jsonb := p -> 'version'; vid uuid; n int; u jsonb; e jsonb;
begin
  for u in select * from jsonb_array_elements(coalesce(p -> 'status_updates', '[]'::jsonb)) loop
    update public.contributions set status = u ->> 'status' where id = (u ->> 'id')::uuid and status <> 'rejected';
  end loop;
  if v is null or jsonb_typeof(v) = 'null' then return null; end if;
  select coalesce(max(version), 0) + 1 into n from public.catalogue_versions
   where barcode = k ->> 'barcode' and pack_qty = (k ->> 'pack_qty')::numeric and pack_unit = k ->> 'pack_unit'
     and variant_key = k ->> 'variant_key' and market = k ->> 'market' and preparation = k ->> 'preparation';
  insert into public.catalogue_versions (version, barcode, pack_qty, pack_unit, variant_key, market, preparation, name, brand, variant, category_tags, basis, nutrients, value_sources)
  values (n, k ->> 'barcode', (k ->> 'pack_qty')::numeric, k ->> 'pack_unit', k ->> 'variant_key', k ->> 'market', k ->> 'preparation',
          v ->> 'name', v ->> 'brand', v ->> 'variant', array(select jsonb_array_elements_text(coalesce(v -> 'category_tags', '[]'::jsonb))),
          v ->> 'basis', v -> 'nutrients', v -> 'value_sources')
  returning id into vid;
  for e in select * from jsonb_array_elements(coalesce(v -> 'evidence', '[]'::jsonb)) loop
    insert into public.version_evidence (version_id, nutrient_id, contribution_id) values (vid, e ->> 'nutrient_id', (e ->> 'contribution_id')::uuid) on conflict do nothing;
  end loop;
  return vid;
end $$;

alter table public.contributions drop column if exists ingredients_text, drop column if exists allergen_statement, drop column if exists may_contain_statement;
alter table public.catalogue_versions drop column if exists ingredients_text, drop column if exists allergen_statement, drop column if exists may_contain_statement;

drop index if exists public.external_product_cache_search_idx;
alter table public.external_product_cache drop column if exists search_text;

commit;
