-- RAHASYA 0003 — discovery (OFF / catalogue), saved_products (TABLE ONLY), external_product_cache (service role only).
-- Atomic and re-runnable. Run AFTER 0002. Only widens allowlists, adds nullable columns and new tables.
begin;

create temp table rahasya_counts on commit drop as
  select (select count(*) from public.scans) as scans, (select count(*) from public.scan_nutrients) as nutrients;

-- Session-only helper (pg_temp; dropped before COMMIT). Replaces a single-column `col = ANY (ARRAY[...])` allowlist,
-- guarded: locks the table ACCESS EXCLUSIVE first, inspects every CHECK touching the column via pg_get_constraintdef(),
-- replaces only an exact allowlist whose value set is known, and ABORTS with a diagnostic on anything else.
-- p_known_old: one comma-joined string per known old value set (no allowlist value contains a comma).
-- p_allow_narrow: false in migrations (never narrow a wider allowlist); true only in the rollback.
create or replace function pg_temp.rahasya_replace_allowlist(
  p_table regclass, p_col text, p_known_old text[], p_new text[], p_new_name text, p_allow_narrow boolean default false)
returns void language plpgsql as $fn$
declare
  r record;
  lits text[];
  skel text;
  want text[] := array(select v from unnest(p_new) v order by 1);
  known boolean;
  i int;
  keep boolean := false;
  to_drop text[] := '{}';
begin
  -- Lock first, so the constraints cannot change between inspection and replacement.
  execute format('lock table %s in access exclusive mode', p_table);

  for r in
    select c.conname, pg_get_constraintdef(c.oid) as def, array_length(c.conkey, 1) as ncols
    from pg_constraint c
    where c.conrelid = p_table and c.contype = 'c'
      and exists (select 1 from pg_attribute a
                  where a.attrelid = c.conrelid and a.attnum = any(c.conkey) and a.attname = p_col)
  loop
    if r.ncols <> 1 then
      raise exception 'RAHASYA migration aborted: multi-column CHECK % on % (% columns) touches %: %',
        r.conname, p_table, r.ncols, p_col, r.def;
    end if;
    skel := regexp_replace(r.def, '''(?:[^'']|'''')*''::text', 'L', 'g');
    skel := regexp_replace(skel, '(L, )+L', 'L', 'g');
    if skel <> format('CHECK ((%s = ANY (ARRAY[L])))', p_col) then
      raise exception 'RAHASYA migration aborted: unexpected CHECK % on %.%: %', r.conname, p_table, p_col, r.def;
    end if;
    lits := array(select distinct m[1] from regexp_matches(r.def, '''((?:[^'']|'''')*)''::text', 'g') m order by 1);
    if not p_allow_narrow and lits @> want and lits <> want then
      keep := true;                                   -- already wider than needed: never narrow
      continue;
    end if;
    known := lits = want;
    for i in 1 .. coalesce(array_length(p_known_old, 1), 0) loop
      known := known or lits = array(select x from unnest(string_to_array(p_known_old[i], ',')) x order by 1);
    end loop;
    if not known then
      raise exception 'RAHASYA migration aborted: CHECK % on %.% has an unknown value set %', r.conname, p_table, p_col, lits;
    end if;
    to_drop := to_drop || r.conname::text;
  end loop;

  if keep then
    if coalesce(array_length(to_drop, 1), 0) > 0 then
      raise exception 'RAHASYA migration aborted: %.% has a wider allowlist and another one: %', p_table, p_col, to_drop;
    end if;
    return;
  end if;
  for i in 1 .. coalesce(array_length(to_drop, 1), 0) loop
    execute format('alter table %s drop constraint %I', p_table, to_drop[i]);
  end loop;
  execute format('alter table %s add constraint %I check (%I = any (array[%s]::text[]))',
    p_table, p_new_name, p_col, (select string_agg(quote_literal(v), ',') from unnest(p_new) v));
end
$fn$;

-- scan_nutrients.source: 0001 or 0002 set → + catalogue_double_transcription, manufacturer
select pg_temp.rahasya_replace_allowlist(
  'public.scan_nutrients', 'source',
  array['package_photo,user_correction,user_entry',
        'package_photo,user_correction,user_entry,open_food_facts'],
  array['package_photo','user_correction','user_entry','open_food_facts','catalogue_double_transcription','manufacturer'],
  'scan_nutrients_source_check');

-- scan_nutrients.extraction_state: 0001 set → + external_record
select pg_temp.rahasya_replace_allowlist(
  'public.scan_nutrients', 'extraction_state',
  array['awaiting_confirmation,needs_review,corrected_by_user,user_confirmed,not_readable,not_declared'],
  array['awaiting_confirmation','needs_review','corrected_by_user','user_confirmed','not_readable','not_declared','external_record'],
  'scan_nutrients_extraction_state_check');

-- scans.data_source: 0002 set → + catalogue
select pg_temp.rahasya_replace_allowlist(
  'public.scans', 'data_source',
  array['package_photo,manual,open_food_facts'],
  array['package_photo','manual','open_food_facts','catalogue'],
  'scans_data_source_check');

alter table public.scans add column if not exists source_ref text check (char_length(source_ref) <= 300);
alter table public.scans add column if not exists retrieved_at timestamptz;          -- set only by a real retrieval
alter table public.scans add column if not exists source_last_modified timestamptz;
alter table public.scans add column if not exists category text check (char_length(category) <= 80);
alter table public.scans add column if not exists category_tags text[];

-- Saved products: TABLE ONLY. Not live persistence until /api/saved exists; the UI says "Saved on this device".
create table if not exists public.saved_products (
  household_id uuid not null references public.households(id) on delete cascade,
  scan_id uuid not null references public.scans(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (household_id, scan_id)
);
alter table public.saved_products enable row level security;
revoke all on table public.saved_products from public, anon;
grant select, insert, update, delete on table public.saved_products to authenticated, service_role;
drop policy if exists own_saved on public.saved_products;
create policy own_saved on public.saved_products for all to authenticated
  using (household_id = public.my_household())
  with check (household_id = public.my_household()
              and scan_id in (select id from public.scans where household_id = public.my_household()));

-- External product cache (Open Food Facts, public community data): service role only. RLS on, no policies.
create table if not exists public.external_product_cache (
  source text not null check (source in ('open_food_facts')),
  key text not null check (char_length(key) between 1 and 400),
  payload jsonb not null,
  api_version text not null,
  retrieved_at timestamptz not null,
  source_last_modified timestamptz,
  primary key (source, key)
);
alter table public.external_product_cache enable row level security;
revoke all on table public.external_product_cache from public, anon, authenticated;
grant select, insert, update, delete on table public.external_product_cache to service_role;

-- Existing data must be untouched.
do $$
declare b record;
begin
  select * into b from rahasya_counts;
  if b.scans <> (select count(*) from public.scans) or b.nutrients <> (select count(*) from public.scan_nutrients) then
    raise exception 'RAHASYA migration aborted: row counts changed (before: scans %, nutrients %)', b.scans, b.nutrients;
  end if;
end $$;

drop function pg_temp.rahasya_replace_allowlist(regclass, text, text[], text[], text, boolean);
commit;
