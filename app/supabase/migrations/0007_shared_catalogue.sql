-- 0007_shared_catalogue.sql — shared catalogue: contributions, community consensus versions, search picks (Phase A).
-- Needs 0001 and 0003 (external_product_cache). NOT YET APPLIED: dry-run only (supabase/checks/pglite-0007.mjs) and a
-- staging check (supabase/checks/P0007_check.sql). Run on Supabase only with explicit approval.
--
--  * Identity key: barcode (14-digit canonical GTIN), pack_qty, pack_unit, variant_key, market, preparation. Rows that
--    differ on any of these are different products and never agree. Names are display fields only.
--  * contributors: a random anonymous id per signed-in user. A user sees only their own row.
--  * contributions: inserted only AS the contributor (not blocked, status 'unconfirmed'). Anyone may read non-rejected
--    rows WITHOUT contributor_id (column grant). Own rows (with the id) via my_contributions().
--  * catalogue_versions: immutable (a trigger refuses UPDATE / DELETE / TRUNCATE for every role, service role too).
--    value_sources holds per-field counts and basis only, never an id. Public read.
--  * version_evidence: version ↔ contribution per nutrient, service role only; deleting a contribution deletes its
--    evidence rows. catalogue_version_status derives "evidence reduced" from it (service role only).
--  * search_picks: (terms, result_key, day, count), no user / IP / session; written only by record_pick(); 90 days.
--  * external_product_cache (0003): + licence (ODbL-1.0), name, brand, barcode. OFF data stays separate and unmixed.
begin;

-- ---------- Open Food Facts cache: provenance columns ----------
alter table public.external_product_cache
  add column if not exists licence text not null default 'ODbL-1.0' check (char_length(licence) between 1 and 40),
  add column if not exists name text check (char_length(name) <= 200),
  add column if not exists brand text check (char_length(brand) <= 120),
  add column if not exists barcode text check (barcode ~ '^\d{8,14}$');
create index if not exists external_product_cache_barcode_idx on public.external_product_cache (barcode);

-- ---------- contributors ----------
create table if not exists public.contributors (
  id             uuid primary key default gen_random_uuid(),
  user_id        uuid not null unique references auth.users (id) on delete cascade,
  created_at     timestamptz not null default now(),
  blocked_at     timestamptz,
  blocked_reason text check (char_length(blocked_reason) <= 200)
);
alter table public.contributors enable row level security;
revoke all on table public.contributors from public, anon, authenticated;
grant select on table public.contributors to authenticated;
grant select, insert, update, delete on table public.contributors to service_role;
drop policy if exists contributors_own on public.contributors;
create policy contributors_own on public.contributors for select to authenticated using (user_id = auth.uid());

-- ---------- contributions ----------
create table if not exists public.contributions (
  id             uuid primary key default gen_random_uuid(),
  contributor_id uuid not null references public.contributors (id) on delete cascade,
  barcode        text not null check (barcode ~ '^\d{14}$'),
  pack_qty       numeric not null check (pack_qty > 0 and pack_qty <= 100000),
  pack_unit      text not null check (pack_unit in ('g', 'ml')),
  variant_key    text not null default '' check (char_length(variant_key) <= 80),
  market         text not null check (market in ('INDIA', 'OTHER', 'UNKNOWN')),
  preparation    text not null check (preparation in ('as_sold', 'prepared')),
  name           text not null check (char_length(name) between 1 and 120),
  brand          text check (char_length(brand) <= 80),
  variant        text check (char_length(variant) <= 80),
  serving_qty    numeric check (serving_qty > 0 and serving_qty <= 100000),
  serving_unit   text check (serving_unit in ('g', 'ml')),
  category_tags  text[] not null default '{}' check (cardinality(category_tags) <= 20),
  nutrients      jsonb not null check (jsonb_typeof(nutrients) = 'array' and jsonb_array_length(nutrients) between 1 and 20 and octet_length(nutrients::text) <= 8192),
  method         text not null check (method in ('label_photo', 'typed')),
  status         text not null default 'unconfirmed' check (status in ('unconfirmed', 'conflict', 'agreed', 'rejected')),
  created_at     timestamptz not null default now()
);
create index if not exists contributions_key_idx on public.contributions (barcode, pack_qty, pack_unit, variant_key, market, preparation);
create index if not exists contributions_contributor_idx on public.contributions (contributor_id, created_at desc);
alter table public.contributions enable row level security;
revoke all on table public.contributions from public, anon, authenticated;
-- Public read of every column EXCEPT contributor_id.
grant select (id, barcode, pack_qty, pack_unit, variant_key, market, preparation, name, brand, variant, serving_qty, serving_unit, category_tags, nutrients, method, status, created_at)
  on public.contributions to anon, authenticated;
-- Insert of the contribution itself; status, id and created_at come from the defaults.
grant insert (contributor_id, barcode, pack_qty, pack_unit, variant_key, market, preparation, name, brand, variant, serving_qty, serving_unit, category_tags, nutrients, method)
  on public.contributions to authenticated;
grant select, insert, update, delete on table public.contributions to service_role;
drop policy if exists contributions_public_read on public.contributions;
create policy contributions_public_read on public.contributions for select to anon, authenticated using (status <> 'rejected');
drop policy if exists contributions_insert_own on public.contributions;
create policy contributions_insert_own on public.contributions for insert to authenticated
  with check (status = 'unconfirmed' and contributor_id in (select c.id from public.contributors c where c.user_id = auth.uid() and c.blocked_at is null));

-- ---------- catalogue_versions (immutable) ----------
create table if not exists public.catalogue_versions (
  id            uuid primary key default gen_random_uuid(),
  version       int not null check (version >= 1),
  barcode       text not null check (barcode ~ '^\d{14}$'),
  pack_qty      numeric not null check (pack_qty > 0),
  pack_unit     text not null check (pack_unit in ('g', 'ml')),
  variant_key   text not null default '' check (char_length(variant_key) <= 80),
  market        text not null check (market in ('INDIA', 'OTHER', 'UNKNOWN')),
  preparation   text not null check (preparation in ('as_sold', 'prepared')),
  name          text not null check (char_length(name) between 1 and 120),
  brand         text check (char_length(brand) <= 80),
  variant       text check (char_length(variant) <= 80),
  category_tags text[] not null default '{}' check (cardinality(category_tags) <= 20),
  basis         text not null check (basis in ('community_agreement', 'admin')),
  nutrients     jsonb not null check (jsonb_typeof(nutrients) = 'array' and jsonb_array_length(nutrients) between 1 and 20),
  -- Counts and basis per field only: no contribution or contributor id may ever appear here.
  value_sources jsonb not null check (jsonb_typeof(value_sources) = 'object' and value_sources::text !~* '[0-9a-f]{8}-[0-9a-f]{4}-'),
  created_at    timestamptz not null default now(),
  constraint catalogue_versions_one_number unique (barcode, pack_qty, pack_unit, variant_key, market, preparation, version)
);
create index if not exists catalogue_versions_barcode_idx on public.catalogue_versions (barcode, version desc);
alter table public.catalogue_versions enable row level security;
revoke all on table public.catalogue_versions from public, anon, authenticated;
grant select on table public.catalogue_versions to anon, authenticated;
grant select, insert on table public.catalogue_versions to service_role;
drop policy if exists catalogue_versions_public_read on public.catalogue_versions;
create policy catalogue_versions_public_read on public.catalogue_versions for select to anon, authenticated using (true);

create or replace function public.catalogue_versions_immutable() returns trigger language plpgsql as $$
begin
  raise exception 'catalogue_versions is immutable: publish a new version instead' using errcode = '42501';
end $$;
drop trigger if exists catalogue_versions_no_change on public.catalogue_versions;
create trigger catalogue_versions_no_change before update or delete on public.catalogue_versions for each row execute function public.catalogue_versions_immutable();
drop trigger if exists catalogue_versions_no_truncate on public.catalogue_versions;
create trigger catalogue_versions_no_truncate before truncate on public.catalogue_versions for each statement execute function public.catalogue_versions_immutable();

-- ---------- version_evidence (service role only) ----------
create table if not exists public.version_evidence (
  version_id      uuid not null references public.catalogue_versions (id),
  nutrient_id     text not null check (char_length(nutrient_id) between 1 and 40),
  contribution_id uuid not null references public.contributions (id) on delete cascade,
  primary key (version_id, nutrient_id, contribution_id)
);
alter table public.version_evidence enable row level security;
revoke all on table public.version_evidence from public, anon, authenticated;
grant select, insert, delete on table public.version_evidence to service_role;

-- ---------- version_reviews (admin outcomes; mutable, service role only) ----------
create table if not exists public.version_reviews (
  id         uuid primary key default gen_random_uuid(),
  version_id uuid not null references public.catalogue_versions (id),
  decision   text not null check (decision in ('kept', 'withdrawn', 'needs_more_evidence')),
  decided_at timestamptz not null default now(),
  note       text check (char_length(note) <= 500)
);
alter table public.version_reviews enable row level security;
revoke all on table public.version_reviews from public, anon, authenticated;
grant select, insert, update, delete on table public.version_reviews to service_role;

-- ---------- derived evidence status (never stored on the version) ----------
create or replace view public.catalogue_version_status with (security_invoker = true) as
select v.id as version_id,
       s.key as nutrient_id,
       s.value ->> 'basis' as field_basis,
       (s.value ->> 'agreeing')::int as published_agreeing,
       r.remaining as remaining_evidence,
       (r.remaining < (s.value ->> 'agreeing')::int and ((s.value ->> 'basis') = 'admin' or r.remaining < 3)) as evidence_reduced
from public.catalogue_versions v
cross join lateral jsonb_each(v.value_sources) s
cross join lateral (select count(*)::int as remaining from public.version_evidence e where e.version_id = v.id and e.nutrient_id = s.key) r;
revoke all on public.catalogue_version_status from public, anon, authenticated;
grant select on public.catalogue_version_status to service_role;

-- ---------- search_picks ----------
create table if not exists public.search_picks (
  terms      text not null check (char_length(terms) between 1 and 160),
  result_key text not null check (char_length(result_key) between 1 and 120),
  day        date not null default current_date,
  count      int not null default 1 check (count >= 1),
  primary key (terms, result_key, day)
);
create index if not exists search_picks_day_idx on public.search_picks (day);
create index if not exists search_picks_key_idx on public.search_picks (result_key);
alter table public.search_picks enable row level security;
revoke all on table public.search_picks from public, anon, authenticated;
grant select on table public.search_picks to service_role;

-- ---------- functions ----------
-- The caller's anonymous contributor id (created on first use).
create or replace function public.my_contributor() returns uuid
language plpgsql security definer set search_path = public, pg_temp as $$
declare u uuid := auth.uid(); c uuid;
begin
  if u is null then raise exception 'sign-in required' using errcode = '42501'; end if;
  insert into public.contributors (user_id) values (u) on conflict (user_id) do nothing;
  select id into c from public.contributors where user_id = u;
  return c;
end $$;

-- The caller's own contributions, with their contributor id (export).
create or replace function public.my_contributions() returns setof public.contributions
language sql stable security definer set search_path = public, pg_temp as $$
  select k.* from public.contributions k join public.contributors c on c.id = k.contributor_id where c.user_id = auth.uid() order by k.created_at
$$;

-- Privacy delete: removes the contributor row; contributions and their evidence rows cascade. Published versions keep
-- their facts and the counts they were published with (no id points back).
create or replace function public.delete_my_contributions() returns int
language plpgsql security definer set search_path = public, pg_temp as $$
declare n int;
begin
  if auth.uid() is null then raise exception 'sign-in required' using errcode = '42501'; end if;
  select count(*) into n from public.contributions k join public.contributors c on c.id = k.contributor_id where c.user_id = auth.uid();
  delete from public.contributors where user_id = auth.uid();
  return n;
end $$;

-- Consensus input for one identity key, with each contributor's ACCOUNT creation time (service role only).
create or replace function public.consensus_pool(p_barcode text, p_pack_qty numeric, p_pack_unit text, p_variant_key text, p_market text, p_preparation text)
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

-- Publish one consensus result atomically: status changes, then (optionally) a new version and its evidence rows.
-- p: { key: {...}, status_updates: [{id, status}], version: null | { basis, name, brand, variant, category_tags, nutrients, value_sources, evidence: [{nutrient_id, contribution_id}] } }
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

-- A search pick: only words that occur in BOTH the query and the picked product (computed by the server), ≤ 5.
-- Prunes rows older than 90 days on the way.
create or replace function public.record_pick(p_terms text[], p_result_key text) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare t text;
begin
  if p_terms is null or cardinality(p_terms) not between 1 and 5 or char_length(coalesce(p_result_key, '')) not between 1 and 120 then
    raise exception 'invalid pick' using errcode = '22023';
  end if;
  foreach t in array p_terms loop
    if t is null or char_length(t) not between 1 and 30 or t ~ '\s' then raise exception 'invalid pick' using errcode = '22023'; end if;
  end loop;
  delete from public.search_picks where day < current_date - 90;
  insert into public.search_picks (terms, result_key) values (array_to_string(array(select x from unnest(p_terms) x order by x), ' '), p_result_key)
  on conflict (terms, result_key, day) do update set count = public.search_picks.count + 1;
end $$;

revoke execute on function public.my_contributor(), public.my_contributions(), public.delete_my_contributions() from public, anon;
grant execute on function public.my_contributor(), public.my_contributions(), public.delete_my_contributions() to authenticated, service_role;
revoke execute on function public.consensus_pool(text, numeric, text, text, text, text), public.publish_consensus(jsonb), public.record_pick(text[], text) from public, anon, authenticated;
grant execute on function public.consensus_pool(text, numeric, text, text, text, text), public.publish_consensus(jsonb), public.record_pick(text[], text) to service_role;
revoke execute on function public.catalogue_versions_immutable() from public, anon, authenticated;

commit;
