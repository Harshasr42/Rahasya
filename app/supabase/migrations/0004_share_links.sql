-- 0004_share_links.sql — secure share links for the bill summary card (FINAL-BUILD-PLAN Phase 7).
-- NOT YET APPLIED: dry-run only (supabase/checks/pglite-0004.mjs). Run on Supabase only with explicit approval.
--  * the 32-byte token is never stored; only its SHA-256 hex
--  * every link expires (≤ 30 days) and can be revoked by its owner
--  * no client role can read or write the table (RLS on, no policies, privileges revoked): the server reads it with
--    the service role through /api/share/*, after checking the owner on writes
--  * the payload is bill facts for the card; family, health and customer fields are refused
begin;

create table if not exists public.share_links (
  token_hash  text primary key check (token_hash ~ '^[0-9a-f]{64}$'),
  owner_id    uuid not null references auth.users (id) on delete cascade,
  kind        text not null check (kind in ('bill_card')),
  payload     jsonb not null check (jsonb_typeof(payload) = 'object' and octet_length(payload::text) <= 65536),
  created_at  timestamptz not null default now(),
  expires_at  timestamptz not null,
  revoked_at  timestamptz,
  constraint share_links_expiry check (expires_at > created_at and expires_at <= created_at + interval '30 days'),
  constraint share_links_no_personal check (not (payload ?| array['phone', 'members', 'member', 'profile', 'profiles', 'family', 'health', 'allergens', 'log']))
);
create index if not exists share_links_owner_idx on public.share_links (owner_id, created_at desc);

alter table public.share_links enable row level security;
revoke all on table public.share_links from public, anon, authenticated;
grant select, insert, update on table public.share_links to service_role;

commit;
