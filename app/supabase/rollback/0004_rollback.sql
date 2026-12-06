-- Rollback for 0004_share_links.sql (drops share links; no 0001–0003 data is touched).
begin;
drop table if exists public.share_links;
commit;
