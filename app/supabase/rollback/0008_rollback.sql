-- Rollback for 0008_scan_pack_text.sql. Drops the packet-text columns (their text is lost). Set SCANS_PACK_COLUMNS unset first.
begin;
alter table public.scans
  drop column if exists ingredients_text,
  drop column if exists allergen_statement,
  drop column if exists may_contain_statement,
  drop column if exists veg_mark,
  drop column if exists claims,
  drop column if exists best_before,
  drop column if exists mfg_date,
  drop column if exists pack_unreadable;
commit;
