-- 0005_saved_alternatives.sql — saved alternatives and alternative feedback (Phase 3). Needs only 0001.
-- NOT YET APPLIED: dry-run only (supabase/checks/pglite-0005.mjs). Run on Supabase only with explicit approval.
--  * one row per household / original / alternative / goal; saved_at null = feedback only
--  * the snapshot is product data as it was when saved; family and health keys are refused
--  * RLS: a household sees and changes only its own rows; anon (not signed in) has no access
-- Why a new table: list_items holds catalogue ids only; saved_products (0003) holds the user's own scans.
begin;

create table if not exists public.saved_alternatives (
  id                 uuid primary key default gen_random_uuid(),
  household_id       uuid not null references public.households (id) on delete cascade,
  original_ref       text not null check (char_length(original_ref) between 1 and 120),
  alternative_source text not null check (alternative_source in ('rahasya_catalogue', 'open_food_facts')),
  alternative_ref    text not null check (char_length(alternative_ref) between 1 and 80),
  goal               text not null check (goal in ('total_sugars', 'added_sugars', 'sodium', 'protein', 'saturated_fat', 'fibre')),
  snapshot           jsonb not null check (jsonb_typeof(snapshot) = 'object' and octet_length(snapshot::text) <= 32768),
  saved_at           timestamptz,
  feedback           text check (feedback in ('like', 'not_relevant')),
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now(),
  constraint saved_alternatives_one_each unique (household_id, original_ref, alternative_source, alternative_ref, goal),
  constraint saved_alternatives_not_empty check (saved_at is not null or feedback is not null),
  constraint saved_alternatives_no_personal check (not (snapshot ?| array['phone', 'members', 'member', 'profile', 'profiles', 'family', 'health', 'conditions', 'targets', 'log']))
);
create index if not exists saved_alternatives_recent_idx on public.saved_alternatives (household_id, saved_at desc);

alter table public.saved_alternatives enable row level security;
revoke all on table public.saved_alternatives from public, anon, authenticated;
grant select, insert, update, delete on table public.saved_alternatives to authenticated, service_role;

drop policy if exists own_saved_alternatives on public.saved_alternatives;
create policy own_saved_alternatives on public.saved_alternatives for all to authenticated
  using (household_id = public.my_household()) with check (household_id = public.my_household());

commit;
