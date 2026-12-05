-- RAHASYA initial schema — doc 05 §3, doc 06 (T-16, T-19, T-30). RLS on every table.
-- Deviations from the planning SQL (all additive): evidence_status + original_* columns on scan_nutrients
-- (TC-PROV-02), extract_idempotency (doc 05 §5), consent writes only via set_consent() (TC-CON-02),
-- rate-limit keys namespaced by auth.uid() so one user cannot exhaust another's bucket.

create extension if not exists pgcrypto;

-- households: one per anonymous auth user
create table public.households (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null unique references auth.users(id) on delete cascade,
  ai_used int not null default 0,
  ai_limit int not null default 30,
  ai_window_start date not null default current_date,
  created_at timestamptz not null default now()
);

create table public.profiles (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households(id) on delete cascade,
  display_name text not null check (char_length(display_name) between 1 and 40),
  is_owner boolean not null default false,
  is_illustrative boolean not null default false,
  created_at timestamptz not null default now()
);
create index on public.profiles(household_id);

create table public.consents (
  id uuid primary key default gen_random_uuid(),
  profile_id uuid not null references public.profiles(id) on delete cascade,
  scope text not null check (scope in ('family_lens','share','log')),
  status text not null check (status in ('granted','withdrawn')),
  method text not null default 'self_attested_shared_device',
  granted_at timestamptz,
  withdrawn_at timestamptz,
  unique (profile_id, scope)
);

create table public.user_targets (
  id uuid primary key default gen_random_uuid(),
  profile_id uuid not null references public.profiles(id) on delete cascade,
  nutrient_id text not null,
  value numeric not null check (value > 0),
  unit text not null check (unit in ('g','mg','kcal')),
  time_basis text not null check (time_basis in ('per_day')),
  origin text not null default 'user_target' check (origin in ('user_target','user_reported_professional_target')),
  unique (profile_id, nutrient_id)
);

create table public.scans (          -- the extracted product, never the image
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households(id) on delete cascade,
  product_name text, brand text, variant text,
  net_qty numeric, net_unit text check (net_unit in ('g','ml')),
  serving_qty numeric, serving_unit text check (serving_unit in ('g','ml')),
  pieces_per_serving numeric, fssai_licence text,
  model_id text, prompt_version text, quality_version text,
  created_at timestamptz not null default now()
);
create index on public.scans(household_id, created_at desc);

create table public.scan_nutrients (
  id uuid primary key default gen_random_uuid(),
  scan_id uuid not null references public.scans(id) on delete cascade,
  nutrient_id text not null,
  printed_name text,
  declared_value numeric,
  declared_unit text check (declared_unit in ('g','mg','mcg','kcal','kJ')),
  basis text check (basis in ('per_100g','per_100ml','per_serving','per_pack')),
  source text not null check (source in ('package_photo','user_correction','user_entry')),
  extraction_state text not null check (extraction_state in
    ('awaiting_confirmation','needs_review','corrected_by_user','user_confirmed','not_readable','not_declared')),
  evidence_status text not null default 'extracted_from_package_photo',
  unavailable_reason text check (unavailable_reason in ('not_declared','not_readable','not_extracted','not_applicable')),
  original_value numeric, original_unit text, original_basis text,
  check (declared_value is not null or unavailable_reason is not null)
);
create index on public.scan_nutrients(scan_id);

create table public.catalogue_products (   -- public read; written only by the service-role seed script
  id uuid primary key default gen_random_uuid(),
  name text not null, brand text not null, variant text not null,
  net_qty numeric not null, net_unit text not null check (net_unit in ('g','ml')),
  barcode text, category text not null,
  serving_qty numeric, serving_unit text check (serving_unit in ('g','ml')),
  pieces_per_serving numeric,
  ingredients text not null,
  allergens_declared text,                  -- null = not available
  fssai_licence text,
  evidence_status text not null check (evidence_status in ('double_transcribed','manufacturer_corroborated')),
  transcriber_a text not null, transcriber_b text not null,
  reconciliation_notes text,
  last_verified_at date not null,
  recall_status text not null default 'not_checked_by_app',
  conflicts text,
  unique (brand, name, variant)
);
create index on public.catalogue_products(category);

create table public.catalogue_nutrients (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.catalogue_products(id) on delete cascade,
  nutrient_id text not null,
  printed_name text not null,
  declared_value numeric,
  declared_unit text check (declared_unit in ('g','mg','mcg','kcal','kJ')),
  basis text check (basis in ('per_100g','per_100ml','per_serving','per_pack')),
  unavailable_reason text check (unavailable_reason in ('not_declared','not_readable','not_extracted','not_applicable')),
  check (declared_value is not null or unavailable_reason is not null),
  unique (product_id, nutrient_id, basis)
);
create index on public.catalogue_nutrients(product_id, nutrient_id);

create table public.list_items (
  id uuid primary key default gen_random_uuid(),
  household_id uuid not null references public.households(id) on delete cascade,
  catalogue_product_id uuid not null references public.catalogue_products(id),
  note text check (char_length(note) <= 200),
  created_at timestamptz not null default now(),
  unique (household_id, catalogue_product_id)
);
create index on public.list_items(household_id);

create table public.rate_limits (
  key text not null,
  window_start timestamptz not null,
  hits int not null default 0,
  primary key (key, window_start)
);

create table public.extract_idempotency (
  household_id uuid not null references public.households(id) on delete cascade,
  key text not null check (char_length(key) between 8 and 80),
  scan_id uuid not null references public.scans(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (household_id, key)
);

-- ---------- RLS ----------
alter table public.households enable row level security;
alter table public.profiles enable row level security;
alter table public.consents enable row level security;
alter table public.user_targets enable row level security;
alter table public.scans enable row level security;
alter table public.scan_nutrients enable row level security;
alter table public.catalogue_products enable row level security;
alter table public.catalogue_nutrients enable row level security;
alter table public.list_items enable row level security;
alter table public.rate_limits enable row level security;          -- no policies: only security-definer functions
alter table public.extract_idempotency enable row level security;

create or replace function public.my_household() returns uuid
language sql stable security definer set search_path = public as $$
  select id from public.households where owner_id = auth.uid()
$$;

create policy own_household on public.households for all to authenticated
  using (owner_id = auth.uid()) with check (owner_id = auth.uid());

create policy own_profiles on public.profiles for all to authenticated
  using (household_id = public.my_household()) with check (household_id = public.my_household());

-- consents: read only; writes go through set_consent() (self-attestation step)
create policy own_consents_read on public.consents for select to authenticated
  using (profile_id in (select id from public.profiles where household_id = public.my_household()));

create policy own_targets on public.user_targets for all to authenticated
  using (profile_id in (select id from public.profiles where household_id = public.my_household()))
  with check (profile_id in (select id from public.profiles where household_id = public.my_household()));

create policy own_scans on public.scans for all to authenticated
  using (household_id = public.my_household()) with check (household_id = public.my_household());

create policy own_scan_nutrients on public.scan_nutrients for all to authenticated
  using (scan_id in (select id from public.scans where household_id = public.my_household()))
  with check (scan_id in (select id from public.scans where household_id = public.my_household()));

create policy catalogue_read on public.catalogue_products for select to anon, authenticated using (true);
create policy catalogue_nutrients_read on public.catalogue_nutrients for select to anon, authenticated using (true);
-- no insert/update/delete policies on catalogue tables => only the service role can write

create policy own_list on public.list_items for all to authenticated
  using (household_id = public.my_household()) with check (household_id = public.my_household());

create policy own_idempotency on public.extract_idempotency for all to authenticated
  using (household_id = public.my_household()) with check (household_id = public.my_household());

-- ---------- functions ----------
-- Atomic daily AI quota (doc 05 §3): UPDATE … WHERE used < limit RETURNING.
create or replace function public.use_ai_quota(h uuid) returns boolean
language sql security definer set search_path = public as $$
  with u as (
    update public.households set
      ai_used = case when ai_window_start < current_date then 1 else ai_used + 1 end,
      ai_window_start = current_date
    where id = h and owner_id = auth.uid()
      and (ai_window_start < current_date or ai_used < ai_limit)
    returning true as ok
  )
  select coalesce((select ok from u), false)
$$;

-- Persistent fixed-window rate limit, keyed per user (shared across serverless instances).
create or replace function public.fn_hit(p_bucket text, p_window_seconds int, p_max int) returns boolean
language plpgsql security definer set search_path = public as $$
declare
  k text := coalesce(auth.uid()::text, 'anon') || ':' || p_bucket;
  ws timestamptz := to_timestamp(floor(extract(epoch from now()) / p_window_seconds) * p_window_seconds);
  n int;
begin
  insert into public.rate_limits as r (key, window_start, hits) values (k, ws, 1)
  on conflict (key, window_start) do update set hits = r.hits + 1
  returning hits into n;
  return n <= p_max;
end $$;

-- Per-IP limit: callable only by the service role (server), so users cannot burn others' IP buckets.
create or replace function public.fn_hit_ip(p_ip text, p_bucket text, p_window_seconds int, p_max int) returns boolean
language plpgsql security definer set search_path = public as $$
declare
  k text := 'ip:' || p_ip || ':' || p_bucket;
  ws timestamptz := to_timestamp(floor(extract(epoch from now()) / p_window_seconds) * p_window_seconds);
  n int;
begin
  insert into public.rate_limits as r (key, window_start, hits) values (k, ws, 1)
  on conflict (key, window_start) do update set hits = r.hits + 1
  returning hits into n;
  return n <= p_max;
end $$;
revoke execute on function public.fn_hit_ip(text, text, int, int) from public, anon, authenticated;

-- Self-attested consent (doc 06 §4): the adult types their own display name. Recorded with method + timestamps.
create or replace function public.set_consent(p_profile uuid, p_scope text, p_action text, p_attested_name text)
returns public.consents
language plpgsql security definer set search_path = public as $$
declare
  prof public.profiles;
  rec public.consents;
begin
  select * into prof from public.profiles where id = p_profile and household_id = public.my_household();
  if not found then raise exception 'not_found' using errcode = 'P0002'; end if;
  if p_scope not in ('family_lens','share','log') or p_action not in ('grant','withdraw') then
    raise exception 'bad_request' using errcode = '22023';
  end if;
  if p_action = 'grant' and lower(trim(p_attested_name)) <> lower(trim(prof.display_name)) then
    raise exception 'attestation_mismatch' using errcode = '42501';
  end if;
  insert into public.consents as c (profile_id, scope, status, method, granted_at, withdrawn_at)
  values (p_profile, p_scope,
          case when p_action = 'grant' then 'granted' else 'withdrawn' end,
          'self_attested_shared_device',
          case when p_action = 'grant' then now() end,
          case when p_action = 'withdraw' then now() end)
  on conflict (profile_id, scope) do update set
    status = excluded.status,
    granted_at = coalesce(excluded.granted_at, c.granted_at),
    withdrawn_at = case when excluded.status = 'withdrawn' then now() else null end
  returning * into rec;
  return rec;
end $$;

revoke execute on function public.use_ai_quota(uuid) from public, anon;
revoke execute on function public.fn_hit(text, int, int) from public, anon;
revoke execute on function public.set_consent(uuid, text, text, text) from public, anon;
grant execute on function public.use_ai_quota(uuid) to authenticated;
grant execute on function public.fn_hit(text, int, int) to authenticated;
grant execute on function public.set_consent(uuid, text, text, text) to authenticated;
grant execute on function public.my_household() to authenticated;

-- Anonymous cleanup (doc 05 §3; P1 cron): delete idle anon users after 30 days (cascades household data).
-- select cron.schedule('anon-cleanup', '0 3 * * *',
--   $$delete from auth.users where is_anonymous and coalesce(last_sign_in_at, created_at) < now() - interval '30 days'$$);
