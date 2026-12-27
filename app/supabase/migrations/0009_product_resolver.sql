-- 0009_product_resolver.sql — product resolver: name search over the Open Food Facts cache, label text on shared
-- entries, and a note of which barcodes the paid web search has already tried.
-- Needs 0003 and 0007. NOT YET APPLIED: dry-run only (supabase/checks/pglite-0009.mjs) and a staging check
-- (supabase/checks/P0009_check.sql). Run on Supabase only with explicit approval, and BEFORE the India import: adding
-- search_text rewrites external_product_cache, which is quick while the table is small.
--
--  * search_text is generated from the cached record itself, so imported and live rows are both searchable. The database
--    only narrows; the app decides whether a name is the same product (never by name similarity alone).
--  * find_cached_products() is for the server only.
--  * Label text on contributions: product words only. E-mails, links, long numbers and image data are refused here as
--    well as in the app, because signed-in users may insert directly.
--  * resolver_web_checks holds a barcode, a date and yes/no: nothing from the search results is ever stored.
begin;

create schema if not exists extensions;
create extension if not exists pg_trgm with schema extensions;
set local search_path = public, extensions;

-- ---------- name search over the Open Food Facts cache ----------
alter table public.external_product_cache
  add column if not exists search_text text generated always as (
    lower(coalesce(payload #>> '{data,product,brand}', '') || ' ' || coalesce(payload #>> '{data,product,name}', ''))
  ) stored;
create index if not exists external_product_cache_search_idx on public.external_product_cache using gin (search_text gin_trgm_ops);

-- Closest names first; among equal names, the same company number (first 7 digits) first.
create or replace function public.find_cached_products(p_text text, p_prefix text default null, p_limit int default 30)
returns table (key text, payload jsonb, retrieved_at timestamptz, same_company boolean, score real)
language sql stable set search_path = public, extensions, pg_temp as $$
  select c.key, c.payload, c.retrieved_at,
         coalesce(p_prefix ~ '^\d{7}$' and lpad(c.key, 13, '0') like p_prefix || '%', false),
         similarity(c.search_text, lower(left(p_text, 160)))
  from public.external_product_cache c
  where c.source = 'open_food_facts' and c.key ~ '^\d{8,14}$' and c.search_text % lower(left(p_text, 160))
  order by 5 desc, 4 desc, 1
  limit least(greatest(coalesce(p_limit, 30), 1), 50)
$$;
revoke execute on function public.find_cached_products(text, text, int) from public, anon, authenticated;
grant execute on function public.find_cached_products(text, text, int) to service_role;

-- ---------- label text on shared entries ----------
alter table public.contributions
  add column if not exists ingredients_text text
    check (char_length(ingredients_text) between 1 and 2000 and ingredients_text !~* '@|https?:|www\.|data:|base64|\d([ -]?\d){9,}'),
  add column if not exists allergen_statement text
    check (char_length(allergen_statement) between 1 and 2000 and allergen_statement !~* '@|https?:|www\.|data:|base64|\d([ -]?\d){9,}'),
  add column if not exists may_contain_statement text
    check (char_length(may_contain_statement) between 1 and 2000 and may_contain_statement !~* '@|https?:|www\.|data:|base64|\d([ -]?\d){9,}');
grant select (ingredients_text, allergen_statement, may_contain_statement) on public.contributions to anon, authenticated;
grant insert (ingredients_text, allergen_statement, may_contain_statement) on public.contributions to authenticated;

alter table public.catalogue_versions
  add column if not exists ingredients_text text check (char_length(ingredients_text) between 1 and 2000),
  add column if not exists allergen_statement text check (char_length(allergen_statement) between 1 and 2000),
  add column if not exists may_contain_statement text check (char_length(may_contain_statement) between 1 and 2000);

-- As in 0007, plus the three text columns (a function's result columns cannot be changed in place).
drop function if exists public.consensus_pool(text, numeric, text, text, text, text);
create function public.consensus_pool(p_barcode text, p_pack_qty numeric, p_pack_unit text, p_variant_key text, p_market text, p_preparation text)
returns table (id uuid, contributor_id uuid, created_at timestamptz, account_created_at timestamptz, blocked boolean, status text, name text, brand text, variant text, category_tags text[], nutrients jsonb, ingredients_text text, allergen_statement text, may_contain_statement text)
language sql stable security definer set search_path = public, pg_temp as $$
  select k.id, k.contributor_id, k.created_at, u.created_at, c.blocked_at is not null, k.status, k.name, k.brand, k.variant, k.category_tags, k.nutrients,
         k.ingredients_text, k.allergen_statement, k.may_contain_statement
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
  insert into public.catalogue_versions (version, barcode, pack_qty, pack_unit, variant_key, market, preparation, name, brand, variant, category_tags, basis, nutrients, value_sources, ingredients_text, allergen_statement, may_contain_statement)
  values (n, k ->> 'barcode', (k ->> 'pack_qty')::numeric, k ->> 'pack_unit', k ->> 'variant_key', k ->> 'market', k ->> 'preparation',
          v ->> 'name', v ->> 'brand', v ->> 'variant', array(select jsonb_array_elements_text(coalesce(v -> 'category_tags', '[]'::jsonb))),
          v ->> 'basis', v -> 'nutrients', v -> 'value_sources', v ->> 'ingredients_text', v ->> 'allergen_statement', v ->> 'may_contain_statement')
  returning id into vid;
  for e in select * from jsonb_array_elements(coalesce(v -> 'evidence', '[]'::jsonb)) loop
    insert into public.version_evidence (version_id, nutrient_id, contribution_id) values (vid, e ->> 'nutrient_id', (e ->> 'contribution_id')::uuid) on conflict do nothing;
  end loop;
  return vid;
end $$;

-- ---------- barcodes the paid web search has tried ----------
create table if not exists public.resolver_web_checks (
  barcode    text primary key check (barcode ~ '^\d{14}$'),
  checked_at timestamptz not null default now(),
  found      boolean not null
);
alter table public.resolver_web_checks enable row level security;
revoke all on table public.resolver_web_checks from public, anon, authenticated;
grant select, insert, update, delete on table public.resolver_web_checks to service_role;

commit;
