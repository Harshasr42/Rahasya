-- RAHASYA 0002 — Open Food Facts source, barcode + data_source on scans, log_entries (P1, no writer yet).
-- Atomic (one transaction) and re-runnable. Run BEFORE 0003. Aborts with a diagnostic on any unexpected CHECK.
-- Preflight, P1/P2 checks and rollback: supabase/checks/, supabase/rollback/. Never run automatically.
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

-- scan_nutrients.source: 0001 set → + open_food_facts
select pg_temp.rahasya_replace_allowlist(
  'public.scan_nutrients', 'source',
  array['package_photo,user_correction,user_entry'],
  array['package_photo','user_correction','user_entry','open_food_facts'],
  'scan_nutrients_source_check');

alter table public.scans add column if not exists barcode text check (barcode ~ '^[0-9]{8,14}$');
alter table public.scans add column if not exists data_source text not null default 'package_photo'
  check (data_source in ('package_photo','manual','open_food_facts'));

-- Log what I ate (P1): owner profile only, explicit confirm. Never written by a scan. No writer exists yet.
create table if not exists public.log_entries (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households(id) on delete cascade,
  profile_id uuid not null references public.profiles(id) on delete cascade,
  scan_id uuid references public.scans(id) on delete set null,
  product_label text not null check (char_length(product_label) <= 200),
  portion jsonb not null,
  nutrients_snapshot jsonb not null,
  confirmed_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);
create index if not exists log_entries_household_created_idx on public.log_entries (household_id, created_at desc);
alter table public.log_entries enable row level security;
revoke all on table public.log_entries from public, anon;
grant select, insert, update, delete on table public.log_entries to authenticated, service_role;
-- Owner-only for SELECT, INSERT, UPDATE and DELETE: same household AND the household's owner profile, in both clauses.
drop policy if exists own_log on public.log_entries;
create policy own_log on public.log_entries for all to authenticated
  using (
    household_id = public.my_household()
    and profile_id in (select id from public.profiles where household_id = public.my_household() and is_owner)
  )
  with check (
    household_id = public.my_household()
    and profile_id in (select id from public.profiles where household_id = public.my_household() and is_owner)
  );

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
