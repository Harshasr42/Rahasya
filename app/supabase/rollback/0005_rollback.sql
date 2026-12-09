-- Rollback for 0005_saved_alternatives.sql. DELETES every saved alternative and feedback row; nothing else.
begin;
drop table if exists public.saved_alternatives;
commit;
