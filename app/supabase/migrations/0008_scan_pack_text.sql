-- 0008_scan_pack_text.sql — T1 "full packet": the text read from the packet besides the nutrition table.
-- Needs 0001 (public.scans). NOT YET APPLIED: dry-run only (supabase/checks/pglite-0008.mjs). Run on Supabase only with
-- explicit approval, then set SCANS_PACK_COLUMNS=1 so /api/extract writes and reads these columns.
--
--  * Copy-only text from the label (ingredients, allergen and may-contain statements, dates, claims), never an image.
--  * All columns are nullable: older scans and manual entries have none. NULL = not printed or not readable;
--    pack_unreadable names the fields the model could not read (shown as "check", never guessed).
--  * No new policy: the existing scans RLS (own household only) covers the new columns.
begin;

alter table public.scans
  add column if not exists ingredients_text text check (char_length(ingredients_text) <= 2000),
  add column if not exists allergen_statement text check (char_length(allergen_statement) <= 2000),
  add column if not exists may_contain_statement text check (char_length(may_contain_statement) <= 2000),
  add column if not exists veg_mark text check (veg_mark in ('green', 'brown', 'none')),
  add column if not exists claims text[] check (cardinality(claims) <= 20),
  add column if not exists best_before text check (char_length(best_before) <= 2000),
  add column if not exists mfg_date text check (char_length(mfg_date) <= 2000),
  add column if not exists pack_unreadable text[] check (
    pack_unreadable <@ array['ingredients', 'allergen_statement', 'may_contain_statement', 'veg_mark', 'claims', 'best_before', 'mfg_date']::text[]
  );

commit;
